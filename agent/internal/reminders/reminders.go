// Package reminders : « rappelle-moi de lancer le live à 20 h ». Les rappels sont gardés dans
// reminders.json et sonnent même si la page de Hune est fermée, tant que Hune tourne près de l'horloge.
//
// Un rappel qui sonne passe dans `rung` : il y reste, et la page le montre, jusqu'à « C'est fait » ou
// « Dans 10 min ». Hune était éteint à l'heure dite : il sonne au lancement suivant, avec l'heure prévue.
package reminders

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

const (
	maxText   = 200
	maxCount  = 100
	Daily     = "day"
	Weekly    = "week"
	lateAfter = 2 * time.Minute // au-delà, on dit l'heure prévue
)

type Reminder struct {
	ID     string    `json:"id"`
	Text   string    `json:"text"`
	At     time.Time `json:"at"`
	Repeat string    `json:"repeat"` // "", Daily ou Weekly
}

// Rung : un rappel qui a sonné et attend une réponse.
type Rung struct {
	ID     string    `json:"id"`
	Text   string    `json:"text"`
	At     time.Time `json:"at"` // l'heure prévue
	RangAt time.Time `json:"rangAt"`
}

// Late : Hune ne tournait pas à l'heure dite.
func (r Rung) Late() bool { return r.RangAt.Sub(r.At) > lateAfter }

type data struct {
	Reminders []Reminder `json:"reminders"`
	Rung      []Rung     `json:"rung"`
}

type Module struct {
	// OnRing est appelé pour chaque rappel qui sonne.
	OnRing func(Rung)
	// Try montre un essai de notification : par-dessus un jeu, ou celle de Windows.
	Try func(game bool)

	path string
	now  func() time.Time
	mu   sync.Mutex
	d    data
}

func New(path string) *Module {
	m := &Module{path: path, now: time.Now}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.d); err != nil {
			log.Printf("reminders.json : %v", err)
		}
	}
	return m
}

// Run fait sonner les rappels. Il regarde l'heure du PC à chaque fois : une mise en veille ne décale rien.
func (m *Module) Run(ctx context.Context) {
	t := time.NewTicker(time.Second)
	defer t.Stop()
	for {
		m.ring()
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (m *Module) ring() {
	m.mu.Lock()
	now := m.now()
	var due []Rung
	next := data{Rung: slices.Clone(m.d.Rung)}
	for _, r := range m.d.Reminders {
		if r.At.After(now) {
			next.Reminders = append(next.Reminders, r)
			continue
		}
		rung := Rung{ID: r.ID, Text: r.Text, At: r.At, RangAt: now.UTC()}
		if r.Repeat != "" {
			// Une seule fois, même après plusieurs jours sans Hune.
			rung.ID = newID()
			r.At = following(r.At, r.Repeat, now)
			next.Reminders = append(next.Reminders, r)
			// Celui d'hier, resté sans réponse, laisse la place à celui d'aujourd'hui.
			next.Rung = slices.DeleteFunc(next.Rung, func(x Rung) bool { return x.Text == r.Text })
		}
		next.Rung = append(next.Rung, rung)
		due = append(due, rung)
	}
	if len(due) > 0 {
		if err := m.keep(next); err != nil {
			log.Printf("rappels : %v", err)
			m.d = next // il sonne quand même, une seule fois
		}
	}
	m.mu.Unlock()
	for _, r := range due {
		if m.OnRing != nil {
			m.OnRing(r)
		}
	}
}

// following : la prochaine fois, à la même heure locale (le changement d'heure ne décale rien).
func following(at time.Time, repeat string, now time.Time) time.Time {
	days := 1
	if repeat == Weekly {
		days = 7
	}
	at = at.In(now.Location())
	for !at.After(now) {
		at = at.AddDate(0, 0, days)
	}
	return at.UTC()
}

// keep écrit d'abord sur le disque : ce que la page affiche survit à une coupure.
func (m *Module) keep(next data) error {
	b, _ := json.MarshalIndent(next, "", "  ")
	if err := safefile.Write(m.path, b, 0o600); err != nil {
		return err
	}
	m.d = next
	return nil
}

// Rung : les rappels qui attendent une réponse.
func (m *Module) Rung() []Rung {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.Clone(m.d.Rung)
}

var (
	errNotFound = errors.New("ce rappel n'existe plus")
	errSave     = errors.New("impossible d'enregistrer ce rappel")
)

func (m *Module) Create(text string, at time.Time, repeat string) error {
	text = strings.Join(strings.FieldsFunc(text, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
	now := m.now()
	switch {
	case text == "":
		return errors.New("écris ce que Hune doit te rappeler")
	case utf8.RuneCountInString(text) > maxText:
		return errors.New("ce rappel est trop long : 200 caractères au plus")
	case repeat != "" && repeat != Daily && repeat != Weekly:
		return errors.New("cette répétition n'existe pas")
	case at.Before(now.Add(-time.Minute)):
		return errors.New("cette heure est déjà passée")
	case at.After(now.AddDate(2, 0, 0)):
		return errors.New("choisis une date dans les deux ans")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.d.Reminders) >= maxCount {
		return errors.New("tu as déjà 100 rappels : supprimes-en un d'abord")
	}
	return m.add(m.d.Rung, Reminder{ID: newID(), Text: text, At: at.UTC(), Repeat: repeat})
}

func (m *Module) add(rung []Rung, r Reminder) error {
	list := append(slices.Clone(m.d.Reminders), r)
	slices.SortStableFunc(list, func(a, b Reminder) int { return a.At.Compare(b.At) })
	if m.keep(data{Reminders: list, Rung: rung}) != nil {
		return errSave
	}
	return nil
}

// Remove supprime un rappel à venir, ou range un rappel qui a sonné (« C'est fait »).
func (m *Module) Remove(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := data{
		Reminders: slices.DeleteFunc(slices.Clone(m.d.Reminders), func(r Reminder) bool { return r.ID == id }),
		Rung:      slices.DeleteFunc(slices.Clone(m.d.Rung), func(r Rung) bool { return r.ID == id }),
	}
	if len(next.Reminders) == len(m.d.Reminders) && len(next.Rung) == len(m.d.Rung) {
		return errNotFound
	}
	if m.keep(next) != nil {
		return errSave
	}
	return nil
}

// Snooze : « Dans 10 min ».
func (m *Module) Snooze(id string, d time.Duration) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	i := slices.IndexFunc(m.d.Rung, func(r Rung) bool { return r.ID == id })
	if i < 0 {
		return errNotFound
	}
	return m.add(slices.Delete(slices.Clone(m.d.Rung), i, i+1), Reminder{ID: id, Text: m.d.Rung[i].Text, At: m.now().Add(d).UTC()})
}

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	// Raw : le texte est celui de l'utilisateur.
	reply := func(w http.ResponseWriter, err error) {
		if err != nil {
			code := http.StatusBadRequest
			if errors.Is(err, errNotFound) {
				code = http.StatusNotFound
			} else if errors.Is(err, errSave) {
				code = http.StatusInternalServerError
			}
			httpx.Error(w, code, err.Error())
			return
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		out := data{Reminders: []Reminder{}, Rung: []Rung{}}
		out.Reminders, out.Rung = append(out.Reminders, m.d.Reminders...), append(out.Rung, m.d.Rung...)
		httpx.Raw(w, out)
	}
	add("GET /api/reminders", func(w http.ResponseWriter, _ *http.Request) { reply(w, nil) })
	add("POST /api/reminders", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Text   string
			At     time.Time
			Repeat string
		}
		if httpx.Decode(w, r, 4<<10, &in) {
			reply(w, m.Create(in.Text, in.At, in.Repeat))
		}
	})
	add("DELETE /api/reminders/{id}", func(w http.ResponseWriter, r *http.Request) { reply(w, m.Remove(r.PathValue("id"))) })
	add("POST /api/reminders/{id}/snooze", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Minutes int }
		if httpx.Decode(w, r, 1<<10, &in) {
			reply(w, m.Snooze(r.PathValue("id"), time.Duration(min(1440, max(1, in.Minutes)))*time.Minute))
		}
	})
	add("POST /api/reminders/try", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Game bool }
		if httpx.Decode(w, r, 1<<10, &in) {
			if m.Try != nil {
				m.Try(in.Game)
			}
			reply(w, nil)
		}
	})
}
