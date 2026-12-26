package twitch

// Le chat montré aux viewers : une page transparente que HUNE Studio pose dans une scène OBS
// (live/chat.go), comme un élément à part. OBS l'ouvre dans son navigateur intégré, sans le jeton
// de Hune : l'adresse porte une clé à part, qui ne permet que de lire le chat, déjà public sur Twitch.
//
// La liaison est un WebSocket et non une lecture en attente (chatRoutes) : le navigateur d'OBS
// n'ouvre que six lectures à la fois par adresse, et chaque scène peut avoir son chat.

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

const (
	overlayKeep  = 50                     // messages envoyés à la page
	overlayPause = 250 * time.Millisecond // un chat qui s'emballe n'est redessiné que 4 fois par seconde
	sampleTime   = 20 * time.Second
)

//go:embed overlay.html
var overlayPage string

type overlay struct {
	key string

	mu   sync.Mutex
	open map[string]int // pages d'OBS branchées en ce moment, par identifiant
}

// loadOverlay lit la clé des pages de chat, ou en crée une.
func loadOverlay(file string) *overlay {
	o := &overlay{open: map[string]int{}}
	var c struct {
		Key string `json:"key"`
	}
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	if len(c.Key) != 32 {
		raw := make([]byte, 16)
		_, _ = rand.Read(raw)
		c.Key = hex.EncodeToString(raw)
		b, _ := json.Marshal(c)
		if err := safefile.Write(file, b, 0o600); err != nil {
			log.Printf("chat dans OBS : %v", err)
		}
	}
	o.key = c.Key
	return o
}

func (o *overlay) count(id string, by int) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.open[id] += by; o.open[id] <= 0 {
		delete(o.open, id)
	}
}

// ChatKey : la clé à mettre dans l'adresse de la page donnée à OBS.
func (m *Module) ChatKey() string { return m.overlay.key }

// ChatOpen dit si la page de chat `id` est ouverte dans OBS en ce moment.
func (m *Module) ChatOpen(id string) bool {
	m.overlay.mu.Lock()
	defer m.overlay.mu.Unlock()
	return m.overlay.open[id] > 0
}

// samples : quelques messages d'exemple, pour régler le chat avant que quelqu'un n'écrive.
func samples() []ChatMessage {
	line := func(id, name, color, notice, text string, badges ...string) ChatMessage {
		c := ChatMessage{ID: "sample-" + id, Time: time.Now().UTC(), Login: name, Name: name, Color: color, Badges: append([]string{}, badges...), Notice: notice, Parts: []ChatPart{}}
		if text != "" {
			c.Parts = append(c.Parts, ChatPart{Text: i18n.T(text)})
		}
		return c
	}
	return []ChatMessage{
		line("1", "Nox", "#9ACD32", "", "Salut tout le monde !", "vip"),
		line("2", "m0nkey", "#1E90FF", "", "Ceci est un exemple : il disparaît tout seul dans quelques secondes.", "moderator"),
		line("3", "lea_gg", "#FF69B4", "s’abonne", ""),
		line("4", "Pixeline", "", "", "Trop bien ce live"),
	}
}

// overlayView : le chat tel que les viewers le voient.
func (c *chat) overlayView(v ChatView) ChatView {
	v.Messages = v.Messages[max(0, len(v.Messages)-overlayKeep):]
	c.mu.Lock()
	sample := time.Now().Before(c.sampleUntil)
	c.mu.Unlock()
	if sample {
		v.Messages = append(append(make([]ChatMessage, 0, len(v.Messages)+4), v.Messages...), samples()...)
	}
	return v
}

// showSamples montre les exemples, puis les retire.
func (c *chat) showSamples(d time.Duration) {
	c.mu.Lock()
	c.sampleUntil = time.Now().Add(d)
	c.mu.Unlock()
	wake := func() { c.update(func(*ChatView) {}) }
	wake()
	time.AfterFunc(d+50*time.Millisecond, wake)
}

func (m *Module) serveOverlay(ctx context.Context, conn *websocket.Conn) {
	ctx = conn.CloseRead(ctx) // la page n'envoie rien ; ctx finit quand elle se ferme
	seen := int64(-1)
	for ctx.Err() == nil {
		v := m.chat.wait(ctx, seen)
		if v.Version != seen {
			seen = v.Version
			b, _ := json.Marshal(m.chat.overlayView(v))
			w, cancel := context.WithTimeout(ctx, 10*time.Second)
			err := conn.Write(w, websocket.MessageText, i18n.JSON(b))
			cancel()
			if err != nil {
				return
			}
		} else { // rien de neuf : vérifier que la page est toujours là
			p, cancel := context.WithTimeout(ctx, 10*time.Second)
			err := conn.Ping(p)
			cancel()
			if err != nil {
				return
			}
		}
		select {
		case <-ctx.Done():
		case <-m.chat.stopped():
			return
		case <-time.After(overlayPause):
		}
	}
}

func (m *Module) overlayRoutes(add func(string, http.HandlerFunc)) {
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("k")), []byte(m.overlay.key)) != 1 {
				http.NotFound(w, r)
				return
			}
			h(w, r)
		}
	}
	add("GET /chat-obs", guard(func(w http.ResponseWriter, r *http.Request) {
		words, _ := json.Marshal(map[string]string{"broadcaster": i18n.T("streamer"), "moderator": i18n.T("modo"), "vip": "VIP", "subscriber": i18n.T("abonné")})
		raw := make([]byte, 12)
		_, _ = rand.Read(raw)
		nonce := hex.EncodeToString(raw)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; img-src https://static-cdn.jtvnw.net; style-src 'unsafe-inline'; connect-src 'self' ws:; script-src 'nonce-"+nonce+"'")
		_, _ = w.Write([]byte(strings.NewReplacer("__NONCE__", nonce, "__BADGES__", string(words)).Replace(overlayPage)))
	}))
	add("GET /api/twitch/overlay", guard(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		if len(id) > 32 {
			http.NotFound(w, r)
			return
		}
		conn, err := websocket.Accept(w, r, nil) // seule une page servie par Hune passe (même origine)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		m.overlay.count(id, 1)
		defer m.overlay.count(id, -1)
		m.serveOverlay(context.WithoutCancel(r.Context()), conn)
	}))
}

// sampleRoute : « Voir un exemple ». Refusé en live : les viewers liraient de faux messages.
func (m *Module) sampleRoute(add func(string, http.HandlerFunc)) {
	add("POST /api/twitch/overlay/sample", func(w http.ResponseWriter, _ *http.Request) {
		if m.LiveNow() != nil {
			httpx.Error(w, http.StatusConflict, "tu es en live : tes viewers verraient les faux messages")
			return
		}
		m.chat.showSamples(sampleTime)
		w.WriteHeader(http.StatusNoContent)
	})
}
