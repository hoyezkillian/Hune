package tidy

// La liaison avec l'extension de navigateur (dossier extension/). Les navigateurs ne laissent
// aucun autre logiciel lire leurs onglets : il faut être dedans.
//
// L'extension se connecte à Hune par WebSocket (une liaison qui reste ouverte dans les deux sens)
// et n'envoie la liste des onglets que si Hune la demande. Elle prouve qui elle est avec une clé
// rangée dans son dossier (hune.json) ; cette clé n'ouvre que cette liaison.
//
// Installée depuis une boutique (Edge), l'extension n'a pas de hune.json : elle se présente sans
// clé, Hune montre « Edge veut se brancher », et lui donne la clé si on accepte. Tant que ce
// n'est pas fait, Hune ne lui demande rien et ne lui envoie rien d'autre.

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

//go:embed all:extension
var extensionFiles embed.FS

// Tab : un onglet ouvert (http ou https seulement).
type Tab struct {
	ID       int    `json:"id"`
	Window   int    `json:"window"`
	URL      string `json:"url"`
	Title    string `json:"title"`
	Pinned   bool   `json:"pinned"`
	Audible  bool   `json:"audible"` // on entend quelque chose
	Selected bool   `json:"selected"`
}

func (b *SavedBrowser) count() int {
	n := 0
	for _, w := range b.Windows {
		n += len(w)
	}
	return n
}

// drop retire les onglets restés ouverts.
func (b *SavedBrowser) drop(left []int) {
	i := 0
	var windows [][]SavedTab
	for _, w := range b.Windows {
		var keep []SavedTab
		for _, t := range w {
			if !slices.Contains(left, b.ids[i]) {
				keep = append(keep, t)
			}
			i++
		}
		if len(keep) > 0 {
			windows = append(windows, keep)
		}
	}
	b.Windows = windows
}

type client struct {
	id, browser, label string
	conn               *websocket.Conn
	gone               chan struct{}

	mu      sync.Mutex
	next    int
	waiting map[int]chan json.RawMessage
}

type link struct {
	dir, url, key string

	mu      sync.Mutex
	clients map[string]*client
	waiting map[string]*guest // sans clé, en attente d'un oui
	refused map[string]bool   // refusées depuis que Hune est lancé : on ne redemande pas
}

// guest : une extension de boutique qui demande à se brancher.
type guest struct {
	id, browser, label string
	answer             chan bool
}

// maxGuests : au-delà, on ne montre plus les demandes (une autre extension qui insisterait).
const maxGuests = 5

// Pairing : une demande, telle que la page la montre.
type Pairing struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

func (l *link) pairings() []Pairing {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := []Pairing{}
	for _, g := range l.waiting {
		out = append(out, Pairing{g.id, g.label})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

var errNoPairing = errors.New("cette demande n’existe plus. Rouvre ton navigateur, puis réessaie")

func (l *link) decide(id string, yes bool) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	g := l.waiting[id]
	if g == nil {
		return errNoPairing
	}
	delete(l.waiting, id)
	if !yes {
		l.refused[id] = true
	}
	g.answer <- yes
	return nil
}

// pair attend la réponse de l'utilisateur, puis donne la clé. false : refusé, ou navigateur fermé.
// again : la personne a cliqué sur « Redemander » dans l'extension.
func (l *link) pair(ctx context.Context, c *client, again bool) bool {
	g := &guest{id: c.id, browser: c.browser, label: c.label, answer: make(chan bool, 1)}
	l.mu.Lock()
	if again {
		delete(l.refused, c.id)
	}
	if old := l.waiting[c.id]; old != nil { // le navigateur a été rouvert : la nouvelle liaison remplace l'ancienne
		delete(l.waiting, c.id)
		old.answer <- false
	}
	if l.refused[c.id] || len(l.waiting) >= maxGuests {
		l.mu.Unlock()
		return false
	}
	l.waiting[c.id] = g
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		if l.waiting[c.id] == g {
			delete(l.waiting, c.id)
		}
		l.mu.Unlock()
	}()
	t := time.NewTicker(pingEvery)
	defer t.Stop()
	for {
		if c.send(ctx, map[string]any{"do": "wait"}) != nil {
			return false
		}
		select {
		case yes := <-g.answer:
			return yes && c.send(ctx, map[string]any{"do": "key", "key": l.key}) == nil
		case <-t.C:
		case <-ctx.Done():
			return false
		}
	}
}

// pingEvery : un petit message régulier, sans lequel le navigateur endort l'extension.
const pingEvery = 20 * time.Second

func newLink(dir, url, key string) *link {
	l := &link{dir: dir, url: url, key: key, clients: map[string]*client{}, waiting: map[string]*guest{}, refused: map[string]bool{}}
	// Déjà installée : on remet le dossier à la version de ce Hune. L'extension se recharge
	// toute seule quand elle voit que sa version a changé.
	if _, err := os.Stat(filepath.Join(dir, "manifest.json")); err == nil {
		if err := l.install(); err != nil {
			log.Printf("extension : %v", err)
		}
	}
	return l
}

func extensionVersion() string {
	var man struct{ Version string }
	b, _ := extensionFiles.ReadFile("extension/manifest.json")
	_ = json.Unmarshal(b, &man)
	return man.Version
}

// install écrit l'extension dans le dossier de Hune, avec l'adresse et la clé à utiliser.
func (l *link) install() error {
	if err := os.MkdirAll(l.dir, 0o700); err != nil {
		return err
	}
	files, err := fs.Sub(extensionFiles, "extension")
	if err != nil {
		return err
	}
	if err := fs.WalkDir(files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		to := filepath.Join(l.dir, filepath.FromSlash(name))
		if d.IsDir() {
			return os.MkdirAll(to, 0o700)
		}
		b, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		return os.WriteFile(to, b, 0o600)
	}); err != nil {
		return err
	}
	b, _ := json.Marshal(map[string]string{"url": l.url, "key": l.key})
	return os.WriteFile(filepath.Join(l.dir, "hune.json"), b, 0o600)
}

// PublicRoutes : l'extension n'a pas le jeton de Hune, seulement sa clé, demandée dans le premier
// message. Un site web ne passe pas : son origine n'est pas celle d'une extension.
func (m *Module) PublicRoutes(add func(string, http.HandlerFunc)) {
	add("GET /api/tidy/extension/link", func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Origin"), "chrome-extension://") || !fromHere(r.RemoteAddr) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true}) // origine vérifiée juste au-dessus
		if err != nil {
			return
		}
		defer conn.CloseNow()
		conn.SetReadLimit(4 << 20)
		m.link.serve(conn)
	})
}

func fromHere(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	ip := net.ParseIP(host)
	return err == nil && ip != nil && ip.IsLoopback()
}

func (l *link) serve(conn *websocket.Conn) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	first, stop := context.WithTimeout(ctx, 5*time.Second)
	_, b, err := conn.Read(first)
	stop()
	var hello struct {
		Key, ID, Browser, Label, Version string
		Store                            bool // vient d'une boutique, qui la met à jour elle-même
		Again                            bool // « Redemander », après un refus
	}
	known := func() bool { return subtle.ConstantTimeCompare([]byte(hello.Key), []byte(l.key)) == 1 }
	if err != nil || json.Unmarshal(b, &hello) != nil || hello.ID == "" || len(hello.ID) > 64 || !known() && (hello.Key != "" || !hello.Store) {
		_ = conn.Close(websocket.StatusPolicyViolation, "")
		return
	}
	if !Browsers[hello.Browser] {
		hello.Browser = ""
	}
	c := &client{id: hello.ID, browser: hello.Browser, label: cut(hello.Label, 40), conn: conn, gone: make(chan struct{}), waiting: map[int]chan json.RawMessage{}}
	defer close(c.gone)
	if !known() && !l.pair(ctx, c, hello.Again) {
		_ = conn.Close(websocket.StatusPolicyViolation, "")
		return
	}
	if !hello.Store && hello.Version != extensionVersion() {
		_ = c.send(ctx, map[string]any{"do": "reload"})
	}
	l.mu.Lock()
	l.clients[c.id] = c
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		if l.clients[c.id] == c {
			delete(l.clients, c.id)
		}
		l.mu.Unlock()
	}()

	go func() {
		t := time.NewTicker(pingEvery)
		defer t.Stop()
		for {
			if c.send(ctx, map[string]any{"do": "ping"}) != nil { // le premier dit « branché »
				conn.CloseNow()
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()
	for {
		_, b, err := conn.Read(ctx)
		if err != nil {
			return
		}
		var msg struct{ ID int }
		if json.Unmarshal(b, &msg) != nil {
			continue
		}
		c.mu.Lock()
		if ch := c.waiting[msg.ID]; ch != nil {
			ch <- b
			delete(c.waiting, msg.ID)
		}
		c.mu.Unlock()
	}
}

func (c *client) send(ctx context.Context, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return c.conn.Write(ctx, websocket.MessageText, b)
}

var errLost = errors.New("l'extension ne répond plus")

// ask envoie une demande et attend sa réponse.
func (c *client) ask(ctx context.Context, timeout time.Duration, msg map[string]any, out any) error {
	ch := make(chan json.RawMessage, 1)
	c.mu.Lock()
	c.next++
	id := c.next
	c.waiting[id] = ch
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.waiting, id)
		c.mu.Unlock()
	}()
	msg["id"] = id
	if err := c.send(ctx, msg); err != nil {
		return errLost
	}
	t := time.NewTimer(timeout)
	defer t.Stop()
	select {
	case b := <-ch:
		return json.Unmarshal(b, out)
	case <-c.gone:
		return errLost
	case <-t.C:
		return context.DeadlineExceeded
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (l *link) all() []*client {
	l.mu.Lock()
	defer l.mu.Unlock()
	out := make([]*client, 0, len(l.clients))
	for _, c := range l.clients {
		out = append(out, c)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].id < out[j].id })
	return out
}

func (l *link) get(id string) *client {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.clients[id]
}

func (l *link) browserOf(id string) string {
	if c := l.get(id); c != nil {
		return c.browser
	}
	return ""
}

func (l *link) browsers() []string {
	var out []string
	for _, c := range l.all() {
		out = append(out, c.browser)
	}
	return out
}

// find donne l'extension du même profil, sinon une autre du même navigateur.
func (l *link) find(id, browser string) string {
	if l.get(id) != nil {
		return id
	}
	for _, c := range l.all() {
		if browser != "" && c.browser == browser {
			return c.id
		}
	}
	return ""
}

// tabs demande leurs onglets à toutes les extensions branchées, en même temps.
func (l *link) tabs(ctx context.Context) []TabGroup {
	list := l.all()
	groups := make([]*TabGroup, len(list))
	var wg sync.WaitGroup
	for i, c := range list {
		wg.Go(func() {
			var r struct{ Tabs []Tab }
			if err := c.ask(ctx, 3*time.Second, map[string]any{"do": "tabs"}, &r); err != nil {
				return
			}
			g := &TabGroup{Client: c.id, Label: c.label, Tabs: []Tab{}}
			for _, t := range r.Tabs {
				if webURL(t.URL) {
					t.Title = cut(t.Title, 200)
					g.Tabs = append(g.Tabs, t)
				}
			}
			groups[i] = g
		})
	}
	wg.Wait()
	out := []TabGroup{}
	for _, g := range groups {
		if g != nil {
			out = append(out, *g)
		}
	}
	return out
}

// closeTabs ferme des onglets et renvoie ceux qui sont restés. Quand le dernier onglet se ferme,
// le navigateur se ferme aussi et l'extension ne répond plus : c'est que tout est parti.
func (l *link) closeTabs(ctx context.Context, id string, ids []int) []int {
	c := l.get(id)
	if c == nil {
		return ids
	}
	var r struct{ Left []int }
	switch err := c.ask(ctx, 15*time.Second, map[string]any{"do": "close", "tabs": ids}, &r); {
	case errors.Is(err, errLost):
		return nil
	case err != nil:
		return ids
	}
	return r.Left
}

func (l *link) openTabs(ctx context.Context, id string, windows [][]SavedTab) (int, error) {
	c := l.get(id)
	if c == nil {
		return 0, errLost
	}
	var r struct{ Opened int }
	// Les onglets s'ouvrent l'un après l'autre pour ne pas bloquer un petit PC : on est patient.
	err := c.ask(ctx, 5*time.Minute, map[string]any{"do": "open", "windows": windows}, &r)
	return r.Opened, err
}

func webURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func cut(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
