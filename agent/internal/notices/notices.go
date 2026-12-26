// Package notices : comment Hune prévient sur ce PC.
//
//   - Dans Hune : de petites notifications dans un coin de la page (web/src/modules/notices). La page
//     les lit par GET /api/notices ; elles restent en mémoire, rien n'est écrit sur le disque.
//   - Hors de Hune : une vraie notification Windows (icône près de l'horloge, package tray). Quand un
//     jeu tourne, Windows les range sans les montrer : Hune affiche alors lui-même une petite carte
//     par-dessus le jeu (card_windows.go), sans rien ajouter dans le jeu ni prendre le clavier.
//
// Un module prévient dans la page par Add, et hors de la page par Desktop.
package notices

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Types de notifications : chacun se coupe à part dans la page (modules/notices/popups.ts).
const (
	KindReminder = "reminder"
	KindAlert    = "alert" // un problème sur le PC
	KindTask     = "task"  // un travail long est fini
)

// Notice : une petite notification dans la page. Les textes arrivent déjà dans la langue choisie.
type Notice struct {
	ID    int64  `json:"id"`
	Kind  string `json:"kind"`
	Tone  string `json:"tone,omitempty"` // "", warning ou critical
	Title string `json:"title"`
	Text  string `json:"text,omitempty"`
	// Route et Anchor : la page et la carte à ouvrir au clic.
	Route  string `json:"route,omitempty"`
	Anchor string `json:"anchor,omitempty"`
	// Ref : le rappel concerné. Il reste affiché tant qu'on n'y a pas répondu.
	Ref string    `json:"ref,omitempty"`
	At  time.Time `json:"at"`
}

// Settings : gardés dans notices.json.
type Settings struct {
	// Windows : une notification Windows quand un rappel sonne.
	Windows bool `json:"windows"`
	// Game : en jeu, la carte posée par-dessus.
	Game  bool `json:"game"`
	Sound bool `json:"sound"`
}

// kept : la page relit toutes les quelques secondes, les plus anciennes ne servent plus.
const kept = 30

type Module struct {
	// Pinned donne les notifications qui restent jusqu'à une réponse (les rappels qui ont sonné).
	Pinned func() []Notice
	// Playing dit si un jeu tourne.
	Playing func(context.Context) bool
	// Toast affiche une notification Windows (tray.Notify).
	Toast func(title, text string, sound bool)

	path string
	card func(title, text string, sound bool) // carte par-dessus le jeu
	full func() bool                          // une appli occupe tout l'écran

	mu   sync.Mutex
	s    Settings
	last int64
	list []Notice
}

func New(path string) *Module {
	// La numérotation part de l'heure : après un redémarrage, elle continue de monter pour la page.
	m := &Module{path: path, s: Settings{Windows: true, Game: true, Sound: true}, last: time.Now().UnixMilli(), card: showCard, full: fullScreen}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("notices.json : %v", err)
		}
	}
	return m
}

// Add affiche une petite notification dans la page de Hune.
func (m *Module) Add(n Notice) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.last++
	n.ID, n.At = m.last, time.Now().UTC()
	m.list = append(m.list, n)
	if len(m.list) > kept {
		m.list = m.list[len(m.list)-kept:]
	}
}

// Desktop prévient hors de la page, selon les réglages.
func (m *Module) Desktop(ctx context.Context, title, text string) {
	m.mu.Lock()
	s := m.s
	m.mu.Unlock()
	inGame := s.Game && Supported && (m.full() || m.Playing != nil && m.Playing(ctx))
	if inGame {
		m.card(title, text, s.Sound)
	}
	if s.Windows && m.Toast != nil {
		m.Toast(title, text, s.Sound && !inGame) // en jeu, elle attend dans le centre de notifications
	}
}

func (m *Module) since(after int64) (int64, []Notice) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := []Notice{}
	if after > 0 { // première lecture d'une page : rien d'ancien
		for _, n := range m.list {
			if n.ID > after {
				out = append(out, n)
			}
		}
	}
	return m.last, out
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	// Raw : les textes sont déjà traduits, et un rappel est écrit par l'utilisateur.
	add("GET /api/notices", func(w http.ResponseWriter, r *http.Request) {
		after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
		last, list := m.since(after)
		pinned := []Notice{}
		if m.Pinned != nil {
			pinned = append(pinned, m.Pinned()...)
		}
		httpx.Raw(w, map[string]any{"last": last, "notices": list, "pinned": pinned})
	})
	reply := func(w http.ResponseWriter) {
		m.mu.Lock()
		defer m.mu.Unlock()
		httpx.JSON(w, struct {
			Available bool     `json:"available"`
			Settings  Settings `json:"settings"`
		}{Supported, m.s})
	}
	add("GET /api/notices/settings", func(w http.ResponseWriter, _ *http.Request) { reply(w) })
	add("PUT /api/notices/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Windows, Game, Sound *bool }
		if !httpx.Decode(w, r, 1<<10, &in) {
			return
		}
		if err := m.change(in.Windows, in.Game, in.Sound); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer ce réglage")
			return
		}
		reply(w)
	})
}

func (m *Module) change(windows, game, sound *bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := m.s
	set := func(to, from *bool) {
		if from != nil {
			*to = *from
		}
	}
	set(&next.Windows, windows)
	set(&next.Game, game)
	set(&next.Sound, sound)
	b, _ := json.MarshalIndent(next, "", "  ")
	if err := safefile.Write(m.path, b, 0o600); err != nil {
		return err
	}
	m.s = next
	return nil
}

// Try montre un essai. game : la carte par-dessus le jeu, même sans jeu ouvert.
func (m *Module) Try(title, text string, game bool) {
	m.mu.Lock()
	sound := m.s.Sound
	m.mu.Unlock()
	if game {
		m.card(title, text, sound)
	} else if m.Toast != nil {
		m.Toast(title, text, sound)
	}
}
