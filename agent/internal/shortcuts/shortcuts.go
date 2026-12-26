// Package shortcuts : piloter Hune sans quitter son jeu, au clavier ou avec un Stream Deck.
//
// Les autres modules proposent des actions (« montrer la scène Pause », « couper le micro ») ;
// ici, on les relie à des touches choisies par l'utilisateur (keyboard_windows.go) et aux
// boutons du plugin Stream Deck (deck.go).
package shortcuts

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Action : ce qu'un raccourci peut faire. ID vaut « famille:nom », par exemple « scene:Pause ».
type Action struct {
	ID    string `json:"id"`
	Group string `json:"group"` // panel, scene, sound, live, challenge, mode, tool
	Label string `json:"label"`
	On    bool   `json:"on"`  // scène affichée, son coupé, live ou enregistrement en cours
	Mic   bool   `json:"mic"` // un micro (pour le dessin de la touche)
}

// Source : un module qui propose des actions.
type Source interface {
	Actions(ctx context.Context) []Action
	// Run fait l'action et dit ce qui s'est passé. handled est faux si elle n'est pas à lui.
	Run(ctx context.Context, id string) (message string, handled bool, err error)
}

type keyboard interface {
	Set(combos []Combo) map[Combo]error
}

// Row : une action, avec sa touche.
type Row struct {
	Action
	Keys    string `json:"keys"`
	Error   string `json:"error"`   // touche refusée par Windows
	Missing bool   `json:"missing"` // introuvable pour l'instant : OBS fermé, scène supprimée
}

// Last : le dernier appui, pour vérifier d'un coup d'œil que ça marche.
type Last struct {
	At    time.Time `json:"at"`
	Label string    `json:"label"`
	Text  string    `json:"text"`
	OK    bool      `json:"ok"`
}

type Overview struct {
	Keyboard bool   `json:"keyboard"` // raccourcis clavier possibles ici (Windows)
	Actions  []Row  `json:"actions"`
	Last     *Last  `json:"last"`
	Deck     Status `json:"deck"`
}

type file struct {
	Keys map[string]string `json:"keys"` // action → touches
	// Renamed : scènes renommées depuis Hune. Les boutons du Stream Deck gardent l'ancien nom.
	Renamed map[string]string `json:"renamed"`
}

const (
	maxKeys    = 60
	pauseLimit = 20 * time.Second
	runLimit   = 30 * time.Second
)

type Module struct {
	// OnDone reçoit l'action réussie et son message, après chaque appui. Optionnel.
	OnDone func(id, msg string)

	path    string
	sources []Source
	kb      keyboard // nil : pas de raccourcis clavier sur ce système
	presses chan Combo
	deck    *deck

	mu     sync.Mutex
	data   file
	combos map[Combo]string // touches → action
	failed map[Combo]error
	last   *Last
	paused time.Time // raccourcis coupés jusque-là, le temps d'en choisir un
	apply  sync.Mutex
}

// New lit shortcuts.json. deckFile est l'endroit où le plugin Stream Deck trouve comment joindre Hune.
func New(path, deckFile, url string, sources ...Source) *Module {
	m := &Module{path: path, sources: sources, deck: newDeck(deckFile, url), presses: make(chan Combo, 8)}
	m.kb = newKeyboard(func(c Combo) {
		select {
		case m.presses <- c:
		default: // déjà huit appuis en attente
		}
	})
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.data); err != nil {
			log.Printf("shortcuts.json : %v", err)
		}
	}
	if m.data.Keys == nil {
		m.data.Keys = map[string]string{}
	}
	if m.data.Renamed == nil {
		m.data.Renamed = map[string]string{}
	}
	return m
}

// Run pose les raccourcis, puis réessaie ceux que Windows a refusés : l'autre logiciel
// (ou l'ancienne copie de Hune, après une mise à jour) a pu se fermer entre-temps.
func (m *Module) Run(ctx context.Context) {
	if m.kb == nil {
		return
	}
	m.refresh()
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			m.kb.Set(nil)
			return
		case c := <-m.presses:
			m.mu.Lock()
			id := m.combos[c]
			m.mu.Unlock()
			if id != "" {
				_, _ = m.press(ctx, id)
			}
		case <-t.C:
			m.mu.Lock()
			again := len(m.failed) > 0 || !m.paused.IsZero() && time.Now().After(m.paused)
			m.mu.Unlock()
			if again {
				m.refresh()
			}
		}
	}
}

// refresh donne à Windows les touches à surveiller.
func (m *Module) refresh() {
	if m.kb == nil {
		return
	}
	m.apply.Lock()
	defer m.apply.Unlock()
	m.mu.Lock()
	combos := map[Combo]string{}
	for id, keys := range m.data.Keys {
		if c, err := ParseCombo(keys); err == nil {
			combos[c] = id
		}
	}
	var list []Combo
	if time.Now().After(m.paused) {
		m.paused = time.Time{}
		for c := range combos {
			list = append(list, c)
		}
	}
	m.combos = combos
	m.mu.Unlock()
	failed := m.kb.Set(list)
	m.mu.Lock()
	m.failed = failed
	m.mu.Unlock()
}

// press fait une action et garde le résultat pour la page.
func (m *Module) press(ctx context.Context, id string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, runLimit)
	defer cancel()
	msg, err := "", errors.New("action inconnue")
	for _, s := range m.sources {
		if text, handled, e := s.Run(ctx, id); handled {
			msg, err = text, e
			break
		}
	}
	l := &Last{At: time.Now().UTC(), Label: labelOf(id), Text: msg, OK: err == nil}
	if err != nil {
		l.Text = err.Error()
	}
	m.mu.Lock()
	m.last = l
	m.mu.Unlock()
	if err == nil && m.OnDone != nil {
		m.OnDone(id, msg)
	}
	return msg, err
}

// labelOf : le nom d'une action qu'aucun module ne propose en ce moment.
func labelOf(id string) string {
	_, name, _ := strings.Cut(id, ":")
	switch id {
	case "live:stream":
		return "Live"
	case "live:record":
		return "Enregistrement"
	case "live:replay":
		return "Garder le moment"
	case "voice:toggle":
		return "Parler à Hune"
	case "panel:toggle":
		return "Panneau Hune"
	case "mode:game":
		return "Mode Jeu"
	case "mode:work":
		return "Mode Travail"
	case "mode:evening":
		return "Mode Soirée"
	}
	return name
}

func (m *Module) actions(ctx context.Context) []Action {
	out := []Action{}
	for _, s := range m.sources {
		out = append(out, s.Actions(ctx)...)
	}
	return out
}

func (m *Module) Overview(ctx context.Context) Overview {
	list := m.actions(ctx)
	ov := Overview{Keyboard: m.kb != nil, Actions: []Row{}, Deck: m.deck.status()}
	m.mu.Lock()
	defer m.mu.Unlock()
	row := func(a Action, missing bool) Row {
		r := Row{Action: a, Keys: m.data.Keys[a.ID], Missing: missing}
		if c, err := ParseCombo(r.Keys); err == nil && m.failed[c] != nil {
			r.Error = m.failed[c].Error()
		}
		return r
	}
	seen := map[string]bool{}
	for _, a := range list {
		seen[a.ID] = true
		ov.Actions = append(ov.Actions, row(a, false))
	}
	var lost []string
	for id := range m.data.Keys {
		if !seen[id] {
			lost = append(lost, id)
		}
	}
	sort.Strings(lost)
	for _, id := range lost {
		group, _, _ := strings.Cut(id, ":")
		ov.Actions = append(ov.Actions, row(Action{ID: id, Group: group, Label: labelOf(id)}, true))
	}
	ov.Last = m.last
	return ov
}

// SetKeys change les touches de quelques actions ("" : plus de raccourci).
func (m *Module) SetKeys(ctx context.Context, in map[string]string) error {
	known := map[string]bool{}
	for _, a := range m.actions(ctx) {
		known[a.ID] = true
	}
	m.mu.Lock()
	next := map[string]string{}
	for id, k := range m.data.Keys {
		next[id] = k
	}
	err := func() error {
		for id, keys := range in {
			if keys == "" {
				delete(next, id)
				continue
			}
			if !known[id] && next[id] == "" {
				return errors.New("« " + labelOf(id) + " » n’existe plus")
			}
			if _, err := ParseCombo(keys); err != nil {
				return err
			}
			next[id] = keys
		}
		used := map[string]string{}
		for id, k := range next {
			if other := used[k]; other != "" {
				if _, changed := in[other]; !changed {
					id, other = other, id
				}
				return errors.New("ces touches servent déjà à « " + labelOf(id) + " »")
			}
			used[k] = id
		}
		if len(next) > maxKeys {
			return errors.New("60 raccourcis au maximum")
		}
		return nil
	}()
	if err == nil {
		old := m.data.Keys
		m.data.Keys, m.paused = next, time.Time{}
		if m.saveLocked() != nil {
			m.data.Keys, err = old, errors.New("impossible d’enregistrer")
		}
	}
	m.mu.Unlock()
	if err == nil {
		m.refresh()
	}
	return err
}

// Pause rend les touches au clavier pendant qu'on choisit un raccourci : sinon, appuyer
// sur des touches déjà prises ferait leur action au lieu de les montrer à la page.
func (m *Module) Pause(on bool) {
	m.mu.Lock()
	m.paused = time.Time{}
	if on {
		m.paused = time.Now().Add(pauseLimit)
	}
	m.mu.Unlock()
	m.refresh()
}

// Rename suit une action dont le nom change (scène renommée depuis Hune).
func (m *Module) Rename(from, to string) {
	m.mu.Lock()
	if keys, ok := m.data.Keys[from]; ok {
		delete(m.data.Keys, from)
		m.data.Keys[to] = keys
	}
	delete(m.data.Renamed, to)
	for old, now := range m.data.Renamed {
		if now == from {
			m.data.Renamed[old] = to
		}
	}
	if len(m.data.Renamed) < 200 {
		m.data.Renamed[from] = to
	}
	if err := m.saveLocked(); err != nil {
		log.Printf("shortcuts.json : %v", err)
	}
	m.mu.Unlock()
	m.refresh()
}

func (m *Module) saveLocked() error {
	b, _ := json.MarshalIndent(m.data, "", "  ")
	return safefile.Write(m.path, b, 0o600)
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/shortcuts", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview(r.Context()))
	})
	add("PUT /api/shortcuts", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Keys map[string]string `json:"keys"`
		}
		if !httpx.Decode(w, r, 16<<10, &in) {
			return
		}
		if err := m.SetKeys(r.Context(), in.Keys); err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Les mêmes actions depuis une page de Hune (le panneau par-dessus le jeu).
	add("POST /api/shortcuts/run", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID string `json:"id"`
		}
		if !httpx.Decode(w, r, 2048, &in) {
			return
		}
		msg, err := m.press(r.Context(), in.ID)
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, map[string]string{"message": msg})
	})
	add("POST /api/shortcuts/pause", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			On bool `json:"on"`
		}
		if httpx.Decode(w, r, 256, &in) {
			m.Pause(in.On)
			w.WriteHeader(http.StatusNoContent)
		}
	})
	add("POST /api/shortcuts/deck", func(w http.ResponseWriter, r *http.Request) {
		if err := m.deck.install(); err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
