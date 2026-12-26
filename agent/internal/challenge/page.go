package challenge

// La page que lit OBS. Comme celle du chat (twitch/overlay.go) : elle est servie sans le jeton de
// Hune, une clé à part ne permet que de lire le défi, et un WebSocket pousse chaque changement.

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/coder/websocket"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

//go:embed page.html
var page string

// Open dit si la page `id` est ouverte dans OBS en ce moment.
func (m *Module) Open(id string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.open[id] > 0
}

func (m *Module) count(id string, by int) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.open[id] += by; m.open[id] <= 0 {
		delete(m.open, id)
	}
}

func (m *Module) PublicRoutes(add func(string, http.HandlerFunc)) {
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if m.key == "" || subtle.ConstantTimeCompare([]byte(r.URL.Query().Get("k")), []byte(m.key)) != 1 {
				http.NotFound(w, r)
				return
			}
			h(w, r)
		}
	}
	add("GET /challenge-obs", guard(func(w http.ResponseWriter, _ *http.Request) {
		words, _ := json.Marshal(map[string]string{
			"title": i18n.T("Mon défi"), "attempt": i18n.T("Tentative"), "last": i18n.T("Dernier boss battu"), "lastOther": i18n.T("Dernier"), "none": i18n.T("Aucun pour le moment"),
			"death": i18n.T("mort"), "deaths": i18n.T("morts"), "games": i18n.T("jeux terminés"), "todo": i18n.T("à jouer"), "now": i18n.T("en cours"), "done": i18n.T("terminé"), "total": i18n.T("Total"),
		})
		raw := make([]byte, 12)
		_, _ = rand.Read(raw)
		nonce := hex.EncodeToString(raw)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; img-src data: https://cdn.cloudflare.steamstatic.com; style-src 'unsafe-inline'; connect-src 'self' ws:; script-src 'nonce-"+nonce+"'")
		_, _ = w.Write([]byte(strings.NewReplacer("__NONCE__", nonce, "__WORDS__", string(words)).Replace(page)))
	}))
	add("GET /api/challenge/overlay", guard(func(w http.ResponseWriter, r *http.Request) {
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
		m.count(id, 1)
		defer m.count(id, -1)
		m.push(conn.CloseRead(context.WithoutCancel(r.Context())), conn)
	}))
}

func (m *Module) push(ctx context.Context, conn *websocket.Conn) {
	beat := time.NewTicker(25 * time.Second)
	defer beat.Stop()
	seen := int64(-1)
	for {
		v, version, changed := m.shown()
		w, cancel := context.WithTimeout(ctx, 10*time.Second)
		var err error
		if version != seen {
			b, _ := json.Marshal(v)
			err = conn.Write(w, websocket.MessageText, b)
			seen = version
		} else { // rien de neuf : vérifier que la page est toujours là
			err = conn.Ping(w)
		}
		cancel()
		if err != nil {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-m.done:
			return
		case <-changed:
		case <-beat.C:
		}
	}
}
