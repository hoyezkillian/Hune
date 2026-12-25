package tidy

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"

	"github.com/hoyezkillian/hune/agent/internal/modes"
)

type fakeApps struct {
	open     []modes.OpenApp
	action   map[string]string // résultat de la fermeture, "closed" par défaut
	closed   []string
	reopened []string
	onOpen   func()
	onClose  func()
}

func (f *fakeApps) Available() bool                                   { return true }
func (f *fakeApps) OpenApps(context.Context) ([]modes.OpenApp, error) { return f.open, nil }
func (f *fakeApps) StartID(_ context.Context, p modes.Program) string { return "start:" + p.Name }
func (f *fakeApps) CloseApps(_ context.Context, list []modes.Program) ([]modes.Result, error) {
	if f.onClose != nil {
		f.onClose()
	}
	var out []modes.Result
	for _, p := range list {
		f.closed = append(f.closed, p.Name)
		a := f.action[p.Name]
		if a == "" {
			a = "closed"
		}
		out = append(out, modes.Result{Name: p.Label, Action: a})
	}
	return out, nil
}
func (f *fakeApps) OpenAgain(id, _ string) error {
	f.reopened = append(f.reopened, id)
	if id == "start:broken" {
		return errors.New("disparu")
	}
	if f.onOpen != nil {
		f.onOpen()
	}
	return nil
}

func app(name, label string) modes.OpenApp {
	return modes.OpenApp{Program: modes.Program{Name: name, Label: label}, Exe: `C:\` + name + ".exe"}
}

func setup(t *testing.T, f *fakeApps) (*Module, *httptest.Server, *[]string) {
	t.Helper()
	urls := &[]string{}
	m := New(filepath.Join(t.TempDir(), "tidy.json"), "http://127.0.0.1:8484", Deps{Apps: f, OpenURL: func(u string) error { *urls = append(*urls, u); return nil }})
	m.wake, m.poll = 50*time.Millisecond, time.Millisecond
	mux := http.NewServeMux()
	add := func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) }
	m.Routes(add)
	m.PublicRoutes(add)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return m, srv, urls
}

// fakeExtension se branche comme la vraie et répond avec answer.
func fakeExtension(t *testing.T, m *Module, srv *httptest.Server, answer func(msg map[string]any) map[string]any) *websocket.Conn {
	t.Helper()
	c, err := dial(srv, "chrome-extension://abc")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	hello, _ := json.Marshal(map[string]string{"key": m.data.Key, "id": "p1", "browser": "chrome", "label": "Google Chrome", "version": extensionVersion()})
	if err := c.Write(context.Background(), websocket.MessageText, hello); err != nil {
		t.Fatal(err)
	}
	go func() {
		for {
			_, b, err := c.Read(context.Background())
			if err != nil {
				return
			}
			var msg map[string]any
			_ = json.Unmarshal(b, &msg)
			if msg["id"] == nil {
				continue // ping
			}
			out := answer(msg)
			if out == nil {
				_ = c.CloseNow()
				return
			}
			out["id"] = msg["id"]
			b, _ = json.Marshal(out)
			_ = c.Write(context.Background(), websocket.MessageText, b)
		}
	}()
	for end := time.Now().Add(3 * time.Second); m.link.get("p1") == nil; time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("extension non branchée")
		}
	}
	return c
}

func dial(srv *httptest.Server, origin string) (*websocket.Conn, error) {
	c, _, err := websocket.Dial(context.Background(), "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/tidy/extension/link", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {origin}}})
	return c, err
}

var threeTabs = []map[string]any{
	{"id": 1, "window": 10, "url": "https://a.fr/", "title": "A", "pinned": true},
	{"id": 2, "window": 10, "url": "https://b.fr/", "title": "B"},
	{"id": 3, "window": 11, "url": "https://c.fr/", "title": "C", "audible": true},
	{"id": 4, "window": 11, "url": "file:///C:/secret.txt", "title": "non"},
}

func request(t *testing.T, body string) Request {
	t.Helper()
	var r Request
	if err := json.Unmarshal([]byte(body), &r); err != nil {
		t.Fatal(err)
	}
	return r
}

func TestOverviewProposesOnlyWhatLiesAround(t *testing.T) {
	f := &fakeApps{open: []modes.OpenApp{app("winword", "Word"), app("spotify", "Spotify"), app("code", "Code"), app("eldenring", "Elden Ring"), app("notepad", "Bloc-notes"), app("chrome", "Chrome"), app("firefox", "Firefox")}}
	m, srv, _ := setup(t, f)
	fakeExtension(t, m, srv, func(map[string]any) map[string]any { return map[string]any{"tabs": threeTabs} })
	m.deps.GameExes = func(context.Context) []string { return []string{"EldenRing.exe"} }
	m.used("code", time.Now())
	m.used("winword", time.Now().Add(-time.Hour))
	m.data.Choices["notepad"] = false
	ov, err := m.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, a := range ov.Apps {
		got[a.Name] = a.Reason
		if a.Selected != (a.Name == "winword") {
			t.Errorf("%s : cochée = %v", a.Name, a.Selected)
		}
	}
	if want := map[string]string{"winword": "", "spotify": "ambient", "code": "recent", "eldenring": "game", "notepad": "kept"}; !reflect.DeepEqual(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
	if want := []Browser{{"chrome", "Chrome", true, true}, {"firefox", "Firefox", false, false}}; !reflect.DeepEqual(ov.Browsers, want) {
		t.Errorf("browsers = %v", ov.Browsers)
	}
	if len(ov.Tabs) != 1 || len(ov.Tabs[0].Tabs) != 3 { // jamais un fichier local
		t.Fatalf("tabs = %+v", ov.Tabs)
	}
	for _, tab := range ov.Tabs[0].Tabs { // épinglé ou avec du son : laissé
		if tab.Selected != (tab.ID == 2) {
			t.Errorf("onglet %d coché = %v", tab.ID, tab.Selected)
		}
	}
	m.deps.Live = func() bool { return true } // en live, rien n'est coché
	ov, _ = m.Overview(context.Background())
	for _, a := range ov.Apps {
		if a.Selected {
			t.Errorf("%s cochée pendant un live", a.Name)
		}
	}
}

func TestTidyThenReopen(t *testing.T) {
	f := &fakeApps{
		open:   []modes.OpenApp{app("winword", "Word"), app("slack", "Slack"), app("admin", "Admin"), app("chrome", "Chrome")},
		action: map[string]string{"winword": "waiting", "admin": "refused"},
	}
	m, srv, _ := setup(t, f)
	var opened any
	fakeExtension(t, m, srv, func(msg map[string]any) map[string]any {
		switch msg["do"] {
		case "tabs":
			return map[string]any{"tabs": threeTabs}
		case "close":
			return map[string]any{"left": []int{2}} // « Quitter le site ? »
		}
		opened = msg["windows"]
		return map[string]any{"opened": 2}
	})
	f.onClose = func() { // la liste est déjà sur le disque quand on ferme
		if b, _ := os.ReadFile(m.path); !strings.Contains(string(b), "https://c.fr/") || !strings.Contains(string(b), "slack") {
			t.Error("rien n'est écrit avant de fermer")
		}
	}
	apps, tabs := 0, 0
	m.OnTidied = func(a, n int) { apps, tabs = a, n }
	rep, err := m.Tidy(context.Background(), request(t, `{"apps":["winword","slack","admin","chrome","absent"],"tabs":[{"client":"p1","ids":[1,2,3,4,99]}],"choices":{"slack":true,"absent":false}}`))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(f.closed, []string{"winword", "slack", "admin"}) {
		t.Errorf("un navigateur ne se ferme jamais comme une appli : %v", f.closed)
	}
	if rep.Apps != 1 || rep.Tabs != 2 || rep.TabsLeft != 1 || !reflect.DeepEqual(rep.Waiting, []string{"Word"}) || !reflect.DeepEqual(rep.Refused, []string{"Admin"}) {
		t.Errorf("rep = %+v", rep)
	}
	if apps != 1 || tabs != 2 {
		t.Errorf("OnTidied(%d, %d)", apps, tabs)
	}
	if !reflect.DeepEqual(m.data.Choices, map[string]bool{"slack": true}) {
		t.Errorf("choices = %v", m.data.Choices)
	}

	// Relu depuis le disque, comme après un redémarrage du PC.
	again := New(m.path, "http://127.0.0.1:8484", m.deps)
	st := again.stashes()[0]
	if len(st.Apps) != 2 || st.tabs() != 2 || again.data.Key != m.data.Key {
		t.Fatalf("stash = %+v", st)
	}

	back, err := m.Reopen(context.Background(), rep.Stash)
	if err != nil || back.Apps != 2 || back.Tabs != 2 || len(back.Failed) != 0 {
		t.Fatalf("reopen = %+v, %v", back, err)
	}
	want := []any{[]any{map[string]any{"url": "https://a.fr/", "title": "A", "pinned": true}}, []any{map[string]any{"url": "https://c.fr/", "title": "C"}}}
	if !reflect.DeepEqual(opened, want) {
		t.Errorf("windows = %v", opened)
	}
	if m.stashes()[0].OpenedAt == nil {
		t.Error("le rangement doit être marqué comme rouvert")
	}
	if m.forget(rep.Stash) != nil || m.forget(rep.Stash) == nil {
		t.Error("oublier : une seule fois")
	}
}

func TestBrowserQuitsWithItsLastTab(t *testing.T) {
	f := &fakeApps{open: []modes.OpenApp{app("chrome", "Chrome"), app("broken", "Cassé")}}
	m, srv, urls := setup(t, f)
	fakeExtension(t, m, srv, func(msg map[string]any) map[string]any {
		if msg["do"] == "tabs" {
			return map[string]any{"tabs": threeTabs}
		}
		return nil // le navigateur s'est fermé
	})
	rep, err := m.Tidy(context.Background(), request(t, `{"apps":["broken"],"tabs":[{"client":"p1","ids":[1,2,3]}]}`))
	if err != nil || rep.Tabs != 3 {
		t.Fatalf("%+v, %v", rep, err)
	}
	// L'extension ne revient pas : les adresses s'ouvrent une par une dans le navigateur par défaut.
	back, err := m.Reopen(context.Background(), rep.Stash)
	if err != nil || back.Tabs != 3 || !reflect.DeepEqual(back.Failed, []string{"Cassé"}) || len(*urls) != 3 {
		t.Errorf("back = %+v, %v, urls = %v", back, err, *urls)
	}
	if !reflect.DeepEqual(f.reopened, []string{"start:broken", "start:chrome"}) {
		t.Errorf("reopened = %v", f.reopened)
	}
}

func TestNothingIsClosedIfTheListCannotBeSaved(t *testing.T) {
	f := &fakeApps{open: []modes.OpenApp{app("slack", "Slack")}}
	m, _, _ := setup(t, f)
	m.path = filepath.Join(t.TempDir(), "absent", "tidy.json")
	if _, err := m.Tidy(context.Background(), request(t, `{"apps":["slack"]}`)); !errors.Is(err, errSave) || len(f.closed) != 0 || len(m.stashes()) != 0 {
		t.Errorf("err = %v, closed = %v", err, f.closed)
	}
	if _, err := m.Tidy(context.Background(), request(t, `{"apps":["chrome"]}`)); !errors.Is(err, errNothing) {
		t.Errorf("err = %v", err)
	}
}

func TestOnlyTheExtensionGetsIn(t *testing.T) {
	m, srv, _ := setup(t, &fakeApps{})
	if c, err := dial(srv, "https://site-piege.fr"); err == nil {
		_ = c.CloseNow()
		t.Error("un site web ne doit pas pouvoir se brancher")
	}
	c, err := dial(srv, "chrome-extension://autre")
	if err != nil {
		t.Fatal(err)
	}
	_ = c.Write(context.Background(), websocket.MessageText, []byte(`{"key":"faux","id":"x","browser":"chrome"}`))
	if _, _, err := c.Read(context.Background()); err == nil || len(m.link.all()) != 0 {
		t.Error("mauvaise clé acceptée")
	}
}

func TestOpenedStashesAreCappedButNeverTheOthers(t *testing.T) {
	m, _, _ := setup(t, &fakeApps{})
	now := time.Now()
	for i := range 60 {
		s := Stash{ID: randomHex(4), Apps: []SavedApp{{Name: "x"}}}
		if i%2 == 0 {
			s.OpenedAt = &now
		}
		m.data.Stashes = append(m.data.Stashes, s)
	}
	m.replace(m.data.Stashes[0])
	if n := len(m.stashes()); n != 30+keepOld {
		t.Errorf("%d rangements", n)
	}
}

// guestSays : une extension installée depuis une boutique se présente, puis on lit ce que Hune répond.
func guestSays(t *testing.T, srv *httptest.Server, hello map[string]any) (say func() map[string]any, c *websocket.Conn) {
	t.Helper()
	c, err := dial(srv, "chrome-extension://boutique")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	b, _ := json.Marshal(hello)
	if err := c.Write(context.Background(), websocket.MessageText, b); err != nil {
		t.Fatal(err)
	}
	return func() map[string]any {
		ctx, stop := context.WithTimeout(context.Background(), 3*time.Second)
		defer stop()
		_, b, err := c.Read(ctx)
		if err != nil {
			return map[string]any{"closed": websocket.CloseStatus(err)}
		}
		var msg map[string]any
		_ = json.Unmarshal(b, &msg)
		return msg
	}, c
}

func TestStoreExtensionNeedsAYes(t *testing.T) {
	m, srv, _ := setup(t, &fakeApps{open: []modes.OpenApp{}})
	hello := map[string]any{"id": "g1", "browser": "msedge", "label": "Microsoft Edge", "version": "9.9.9", "store": true}
	post := func(body string) int {
		res, err := http.Post(srv.URL+"/api/tidy/pairing/g1", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	refused := func(what string, msg map[string]any) {
		t.Helper()
		if msg["closed"] != websocket.StatusPolicyViolation {
			t.Fatalf("%s : %v", what, msg)
		}
	}

	if code := post(`{"accept":true}`); code != http.StatusNotFound {
		t.Fatalf("aucune demande : %d", code)
	}
	// Avant le oui : visible dans la page, mais aucun onglet lu et aucune clé donnée.
	say, _ := guestSays(t, srv, hello)
	if msg := say(); msg["do"] != "wait" {
		t.Fatalf("attente : %v", msg)
	}
	ov, err := m.Overview(context.Background())
	if err != nil || len(ov.Pairing) != 1 || ov.Pairing[0] != (Pairing{"g1", "Microsoft Edge"}) || len(ov.Tabs) != 0 || m.link.get("g1") != nil {
		t.Fatalf("demande : %+v, %v", ov, err)
	}

	// Refusée : fermée, et elle ne revient pas seule à l'écran.
	if code := post(`{"accept":false}`); code != http.StatusNoContent {
		t.Fatal(code)
	}
	refused("refus", say())
	say, _ = guestSays(t, srv, hello)
	refused("deuxième essai", say())

	// « Redemander », puis oui : la clé arrive, et l'extension est branchée.
	hello["again"] = true
	say, _ = guestSays(t, srv, hello)
	if msg := say(); msg["do"] != "wait" {
		t.Fatalf("redemande : %v", msg)
	}
	if code := post(`{"accept":true}`); code != http.StatusNoContent {
		t.Fatal(code)
	}
	if msg := say(); msg["do"] != "key" || msg["key"] != m.data.Key {
		t.Fatalf("clé : %v", msg)
	}
	for end := time.Now().Add(3 * time.Second); m.link.get("g1") == nil; time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("extension non branchée après le oui")
		}
	}
	if len(m.link.pairings()) != 0 {
		t.Fatal("la demande reste affichée")
	}

	// Une mauvaise clé n'ouvre pas de demande, et une extension sans clé hors boutique non plus.
	hello["key"] = "fausse"
	say, _ = guestSays(t, srv, hello)
	refused("mauvaise clé", say())
	say, _ = guestSays(t, srv, map[string]any{"id": "g2", "browser": "chrome"})
	refused("sans clé, sans boutique", say())
}

func TestReopenedBrowserReplacesItsRequest(t *testing.T) {
	m, srv, _ := setup(t, &fakeApps{open: []modes.OpenApp{}})
	hello := map[string]any{"id": "g1", "browser": "msedge", "label": "Microsoft Edge", "store": true}
	first, _ := guestSays(t, srv, hello)
	first()
	second, _ := guestSays(t, srv, hello)
	if msg := second(); msg["do"] != "wait" {
		t.Fatalf("deuxième liaison : %v", msg)
	}
	if msg := first(); msg["closed"] != websocket.StatusPolicyViolation {
		t.Fatalf("première liaison : %v", msg)
	}
	if err := m.link.decide("g1", true); err != nil {
		t.Fatal(err)
	}
	if msg := second(); msg["do"] != "key" {
		t.Fatalf("clé : %v", msg)
	}
}
