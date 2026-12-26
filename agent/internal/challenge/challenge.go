// Package challenge : le défi affiché aux viewers (« tous les boss de tous les Souls, sans mourir »).
// Titre, jeux avec leur avancée, dernier boss, morts, tentative et chrono, gardés dans challenge.json.
//
// HUNE Studio le pose dans une scène OBS comme le chat (live/chat.go) : une page transparente, servie
// par page.go. Les compteurs se changent dans Hune, par un raccourci clavier ou un Stream Deck.
package challenge

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"regexp"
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
	maxGames = 12
	maxImage = 150_000 // l'image d'un jeu, déjà réduite par la page
	maxCount = 9999

	clockNote = 30 * time.Second // le chrono qui tourne est noté à ce rythme
	clockGap  = 2 * time.Minute  // plus long sans note : le PC était en veille
)

type Game struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	AppID int    `json:"appId"` // jeu Steam : son image vient de Steam, 0 sinon
	Image string `json:"image"` // image choisie, data:image/jpeg;base64,…
	Done  int    `json:"done"`
	Total int    `json:"total"` // 0 = inconnu
}

type Look struct {
	Background string `json:"background"` // #rrggbb, vide = transparent
	Opacity    int    `json:"opacity"`
	Accent     string `json:"accent"` // jeu en cours, titres
	Serif      bool   `json:"serif"`  // lettres à empattements, comme dans un jeu de rôle
	Border     int    `json:"border"` // en % de la taille du texte
	Radius     int    `json:"radius"`
}

// Hideable : ce qu'on peut retirer du panneau.
var hideable = []string{"attempt", "last", "deaths", "clock", "games"}

type Challenge struct {
	Title    string   `json:"title"`
	Subtitle string   `json:"subtitle"`
	Rule     string   `json:"rule"` // « Sans mourir »
	Unit     string   `json:"unit"` // ce qu'on compte ; vide = « boss »
	Games    []Game   `json:"games"`
	Current  string   `json:"current"` // identifiant du jeu en cours
	Last     string   `json:"last"`    // dernier boss battu
	Attempt  int      `json:"attempt"`
	Deaths   int      `json:"deaths"`
	Hide     []string `json:"hide"`
	Look     Look     `json:"look"`
	// Chrono : temps déjà compté, et depuis quand il tourne (zéro = en pause).
	ElapsedMs int64     `json:"elapsedMs"`
	Since     time.Time `json:"since"`
}

func fresh() Challenge {
	return Challenge{Games: []Game{}, Attempt: 1, Hide: []string{"clock"}, Look: Look{Background: "#0b0b0a", Opacity: 70, Accent: "#d9b45b", Serif: true, Radius: 40}}
}

var (
	colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	idRe    = regexp.MustCompile(`^[0-9a-zA-Z-]{1,40}$`)
)

const jpeg = "data:image/jpeg;base64,"

// clean vérifie ce qui arrive de la page (ou d'un fichier rapporté d'un autre PC).
func (c *Challenge) clean() error {
	for _, f := range []struct {
		text *string
		max  int
	}{{&c.Title, 60}, {&c.Subtitle, 80}, {&c.Rule, 40}, {&c.Unit, 20}, {&c.Last, 60}} {
		if *f.text = tidyText(*f.text); utf8.RuneCountInString(*f.text) > f.max {
			return errors.New("ce texte est trop long")
		}
	}
	if len(c.Games) > maxGames {
		return errors.New("12 jeux au plus")
	}
	seen := map[string]bool{}
	for i := range c.Games {
		g := &c.Games[i]
		g.Name = tidyText(g.Name)
		if g.Name == "" || utf8.RuneCountInString(g.Name) > 60 || !idRe.MatchString(g.ID) || seen[g.ID] || g.AppID < 0 {
			return errors.New("donne un nom à chaque jeu")
		}
		seen[g.ID] = true
		if g.Image != "" {
			b, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(g.Image, jpeg))
			if len(g.Image) > maxImage || !strings.HasPrefix(g.Image, jpeg) || err != nil || http.DetectContentType(b) != "image/jpeg" {
				return errors.New("image illisible")
			}
		}
		g.Total = bound(g.Total)
		if g.Done = bound(g.Done); g.Total > 0 {
			g.Done = min(g.Done, g.Total)
		}
	}
	if !seen[c.Current] {
		if c.Current = ""; len(c.Games) > 0 {
			c.Current = c.Games[0].ID
		}
	}
	c.Attempt, c.Deaths = max(1, bound(c.Attempt)), bound(c.Deaths)
	c.ElapsedMs = max(0, c.ElapsedMs)
	c.Hide = slices.DeleteFunc(slices.Compact(slices.Sorted(slices.Values(c.Hide))), func(h string) bool { return !slices.Contains(hideable, h) })
	if c.Games == nil {
		c.Games = []Game{}
	}
	if c.Hide == nil {
		c.Hide = []string{}
	}
	l := c.Look
	if l.Background != "" && !colorRe.MatchString(l.Background) || !colorRe.MatchString(l.Accent) || l.Opacity < 0 || l.Opacity > 100 || l.Border < 0 || l.Border > 50 || l.Radius < 0 || l.Radius > 150 {
		return errors.New("réglage du défi invalide")
	}
	return nil
}

func bound(n int) int { return min(maxCount, max(0, n)) }

func tidyText(s string) string {
	return strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
}

func (c Challenge) clone() Challenge {
	c.Games, c.Hide = slices.Clone(c.Games), slices.Clone(c.Hide)
	return c
}

type Module struct {
	path string
	key  string // de la page donnée à OBS, la même que celle du chat
	now  func() time.Time

	mu      sync.Mutex
	c       Challenge
	version int64
	changed chan struct{}
	open    map[string]int // pages ouvertes dans OBS
	done    chan struct{}
}

func New(path, key string) *Module {
	m := &Module{path: path, key: key, now: time.Now, c: fresh(), changed: make(chan struct{}), open: map[string]int{}, done: make(chan struct{})}
	if b, err := os.ReadFile(path); err == nil {
		c := fresh()
		if err = json.Unmarshal(b, &c); err == nil {
			err = c.clean()
		}
		if err != nil {
			log.Printf("challenge.json : %v", err)
		} else {
			// Hune arrêté net (coupure, plantage) : le chrono reprend en pause, au dernier temps noté.
			c.Since = time.Time{}
			m.c = c
		}
	}
	go func() {
		t := time.NewTicker(clockNote)
		defer t.Stop()
		for {
			select {
			case <-m.done:
				return
			case <-t.C:
				m.noteClock()
			}
		}
	}()
	return m
}

// noteClock écrit le temps compté jusqu'ici. Les pages comptent seules : elles ne sont prévenues
// qu'après une veille, dont le temps est retiré.
func (m *Module) noteClock() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.c.Since.IsZero() {
		return
	}
	now := m.wall()
	slept := now.Sub(m.c.Since) > clockGap
	m.c.ElapsedMs, m.c.Since = m.c.elapsed(now), now
	b, _ := json.MarshalIndent(m.c, "", "  ")
	if err := safefile.Write(m.path, b, 0o600); err != nil {
		log.Printf("challenge.json : %v", err)
	}
	if slept {
		m.tell()
	}
}

// wall : l'heure de l'horloge, qui avance aussi pendant une veille.
func (m *Module) wall() time.Time { return m.now().UTC().Round(0) }

// tell prévient les pages ouvertes ; m.mu est tenu.
func (m *Module) tell() {
	m.version++
	close(m.changed)
	m.changed = make(chan struct{})
}

// Close libère les pages ouvertes, pour que Hune se ferme sans attendre, et met le chrono en pause :
// sinon, une nuit PC éteint compterait dans le défi.
func (m *Module) Close() {
	if !m.Current().Since.IsZero() {
		_ = m.Press("clock", 1, "", "")
	}
	close(m.done)
}

func (m *Module) Current() Challenge {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.c.clone()
}

// Ready : il y a de quoi compter.
func (m *Module) Ready() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.c.Games) > 0
}

func (m *Module) change(f func(c *Challenge) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := m.c.clone()
	if err := f(&next); err != nil {
		return err
	}
	if err := next.clean(); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(next, "", "  ")
	if safefile.Write(m.path, b, 0o600) != nil {
		return errors.New("impossible d’enregistrer le défi")
	}
	m.c = next
	m.tell()
	return nil
}

// Patch : ce que la page change (nil = inchangé). Les compteurs passent par Press : un raccourci
// tapé pendant qu'on écrit un titre n'est jamais perdu.
type Patch struct {
	Title    *string   `json:"title"`
	Subtitle *string   `json:"subtitle"`
	Rule     *string   `json:"rule"`
	Unit     *string   `json:"unit"`
	Games    *[]Game   `json:"games"` // sans « done », gardé
	Current  *string   `json:"current"`
	Last     *string   `json:"last"`
	Hide     *[]string `json:"hide"`
	Look     *Look     `json:"look"`
}

func (m *Module) Set(p Patch) error {
	return m.change(func(c *Challenge) error {
		for to, from := range map[*string]*string{&c.Title: p.Title, &c.Subtitle: p.Subtitle, &c.Rule: p.Rule, &c.Unit: p.Unit, &c.Current: p.Current, &c.Last: p.Last} {
			if from != nil {
				*to = *from
			}
		}
		if p.Games != nil {
			done := map[string]int{}
			for _, g := range c.Games {
				done[g.ID] = g.Done
			}
			c.Games = slices.Clone(*p.Games)
			for i := range c.Games {
				c.Games[i].Done = done[c.Games[i].ID]
			}
		}
		if p.Hide != nil {
			c.Hide = *p.Hide
		}
		if p.Look != nil {
			c.Look = *p.Look
		}
		return nil
	})
}

// Press change un compteur : boss, death, attempt (tout repart à zéro), clock, clock-reset.
func (m *Module) Press(what string, by int, game, name string) error {
	if by == 0 {
		by = 1
	}
	return m.change(func(c *Challenge) error {
		switch what {
		case "boss":
			if game == "" {
				game = c.Current
			}
			i := slices.IndexFunc(c.Games, func(g Game) bool { return g.ID == game })
			if i < 0 {
				return errors.New("ajoute d’abord un jeu à ton défi")
			}
			c.Games[i].Done += by
			if by > 0 {
				c.Last = name // sans nom, l'ancien serait faux
			}
		case "death":
			c.Deaths += by
		case "attempt":
			c.Attempt += by
			c.Deaths, c.Last, c.ElapsedMs, c.Since = 0, "", 0, time.Time{}
			for i := range c.Games {
				c.Games[i].Done = 0
			}
			if len(c.Games) > 0 {
				c.Current = c.Games[0].ID
			}
		case "clock":
			if c.Since.IsZero() {
				c.Since = m.wall()
			} else {
				c.ElapsedMs, c.Since = c.elapsed(m.wall()), time.Time{}
			}
		case "clock-reset":
			c.ElapsedMs, c.Since = 0, time.Time{}
		default:
			return errors.New("ce compteur n’existe pas")
		}
		return nil
	})
}

func (c Challenge) elapsed(now time.Time) int64 {
	if c.Since.IsZero() {
		return c.ElapsedMs
	}
	run := now.Sub(c.Since)
	if run < 0 || run > clockGap { // heure du PC changée, ou veille
		run = 0
	}
	return c.ElapsedMs + run.Milliseconds()
}

// view : ce que lisent Hune et la page d'OBS. Le chrono est donné déjà compté : chaque page
// continue seule, sans dépendre de l'heure du PC.
type view struct {
	Challenge
	ElapsedMs int64 `json:"elapsedMs"`
	Running   bool  `json:"running"`
}

func (m *Module) shown() (view, int64, <-chan struct{}) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.c.clone()
	return view{Challenge: c, ElapsedMs: c.elapsed(m.wall()), Running: !c.Since.IsZero()}, m.version, m.changed
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	answer := func(w http.ResponseWriter, err error) {
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		v, _, _ := m.shown()
		httpx.Raw(w, v) // que des textes écrits par l'utilisateur
	}
	add("GET /api/challenge", func(w http.ResponseWriter, _ *http.Request) { answer(w, nil) })
	add("PUT /api/challenge", func(w http.ResponseWriter, r *http.Request) {
		var p Patch
		if httpx.Decode(w, r, 3<<20, &p) {
			answer(w, m.Set(p))
		}
	})
	add("POST /api/challenge/press", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			What string `json:"what"`
			By   int    `json:"by"`
			Game string `json:"game"`
			Name string `json:"name"`
		}
		if httpx.Decode(w, r, 4096, &in) {
			answer(w, m.Press(in.What, in.By, in.Game, in.Name))
		}
	})
}
