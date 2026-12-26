// Package challenge : le défi affiché aux viewers (« tous les boss de tous les Souls, sans mourir »).
// Le panneau est fait de blocs au choix (blocks.go) : titre, textes, compteurs, jeux, chrono, images…
// Tout est gardé dans challenge.json, et l'image de fond importée dans challenge-image.json, pour ne
// pas la réécrire à chaque point compté.
//
// HUNE Studio le pose dans une scène OBS comme le chat (live/chat.go) : une page transparente, servie
// par page.go. Les compteurs se changent dans Hune, par un raccourci clavier ou un Stream Deck.
package challenge

import (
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

// Counter : un compteur au nom choisi (morts, victoires, défaites…).
type Counter struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Value int    `json:"value"`
	Goal  int    `json:"goal"` // 0 = sans objectif
	Keep  bool   `json:"keep"` // garde sa valeur à la tentative suivante
}

type Look struct {
	Background string `json:"background"` // #rrggbb, vide = transparent
	Opacity    int    `json:"opacity"`
	Accent     string `json:"accent"` // jeu en cours, barre, contour
	Font       string `json:"font"`
	Border     int    `json:"border"` // en % de la taille du texte
	Radius     int    `json:"radius"`
	Free       bool   `json:"free"` // blocs placés à la main ; sinon, Hune les range
}

type Challenge struct {
	Blocks   []Block   `json:"blocks"`
	Counters []Counter `json:"counters"`
	Unit     string    `json:"unit"` // ce qu'on bat dans chaque jeu ; vide = « boss »
	Games    []Game    `json:"games"`
	Current  string    `json:"current"` // identifiant du jeu en cours
	Last     string    `json:"last"`    // dernier boss battu
	Attempt  int       `json:"attempt"`
	Look     Look      `json:"look"`
	Picture  Picture   `json:"picture"` // le fond importé (picture.go)
	// Chrono : temps déjà compté, et depuis quand il tourne (zéro = en pause).
	ElapsedMs int64     `json:"elapsedMs"`
	Since     time.Time `json:"since"`
}

func fresh() Challenge {
	return Challenge{Blocks: []Block{{ID: "title", Kind: "title", Size: 100}}, Counters: []Counter{}, Games: []Game{}, Attempt: 1, Look: Look{Background: "#0b0b0a", Opacity: 70, Accent: "#d9b45b", Font: "serif", Radius: 40}}
}

var (
	colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	idRe    = regexp.MustCompile(`^[0-9a-zA-Z-]{1,40}$`)
)

// clean vérifie ce qui arrive de la page (ou d'un fichier rapporté d'un autre PC).
func (c *Challenge) clean() error {
	for _, f := range []struct {
		text *string
		max  int
	}{{&c.Unit, 20}, {&c.Last, 60}} {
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
		if g.Image != "" && (len(g.Image) > maxImage || !isPicture(g.Image)) {
			return errors.New("image illisible")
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
	c.Attempt = max(1, bound(c.Attempt))
	c.ElapsedMs = max(0, c.ElapsedMs)
	if c.Games == nil {
		c.Games = []Game{}
	}
	if err := c.cleanCounters(); err != nil {
		return err
	}
	if err := c.cleanBlocks(); err != nil {
		return err
	}
	l := c.Look
	if l.Background != "" && !colorRe.MatchString(l.Background) || !colorRe.MatchString(l.Accent) || l.Opacity < 0 || l.Opacity > 100 || l.Border < 0 || l.Border > 50 || l.Radius < 0 || l.Radius > 150 || !slices.Contains(fontNames, l.Font) {
		return errors.New("réglage du défi invalide")
	}
	return nil
}

func bound(n int) int { return min(maxCount, max(0, n)) }

func tidyText(s string) string {
	return strings.Join(strings.FieldsFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }), " ")
}

func (c Challenge) clone() Challenge {
	c.Games, c.Counters, c.Blocks = slices.Clone(c.Games), slices.Clone(c.Counters), slices.Clone(c.Blocks)
	return c
}

type Module struct {
	path string
	key  string // de la page donnée à OBS, la même que celle du chat
	now  func() time.Time
	// Playing : le jeu lancé en ce moment, quand le défi n'en nomme aucun. nil = inconnu.
	playing func() string

	mu      sync.Mutex
	c       Challenge
	version int64
	changed chan struct{}
	image   string         // le fond importé, data:image/…
	open    map[string]int // pages ouvertes dans OBS
	done    chan struct{}
}

func New(path, key string, playing func() string) *Module {
	m := &Module{path: path, key: key, playing: playing, now: time.Now, c: fresh(), changed: make(chan struct{}), open: map[string]int{}, done: make(chan struct{})}
	if b, err := os.ReadFile(path); err == nil {
		c, err := read(b)
		if err != nil {
			log.Printf("challenge.json : %v", err)
		} else {
			// Hune arrêté net (coupure, plantage) : le chrono reprend en pause, au dernier temps noté.
			c.Since = time.Time{}
			m.c = c
		}
	}
	m.loadPicture()
	go func() {
		playing := ""
		t := time.NewTicker(clockNote)
		defer t.Stop()
		for {
			select {
			case <-m.done:
				return
			case <-t.C:
				m.noteClock()
				if m.playing != nil && playing != m.playing() { // autre jeu lancé : les pages le montrent
					playing = m.playing()
					m.mu.Lock()
					m.tell()
					m.mu.Unlock()
				}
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
	Blocks   *[]Block   `json:"blocks"`
	Counters *[]Counter `json:"counters"` // sans « value », gardé
	Unit     *string    `json:"unit"`
	Games    *[]Game    `json:"games"` // sans « done », gardé
	Current  *string    `json:"current"`
	Last     *string    `json:"last"`
	Look     *Look      `json:"look"`
}

func (m *Module) Set(p Patch) error {
	return m.change(func(c *Challenge) error {
		for to, from := range map[*string]*string{&c.Unit: p.Unit, &c.Current: p.Current, &c.Last: p.Last} {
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
		if p.Counters != nil {
			value := map[string]int{}
			for _, x := range c.Counters {
				value[x.ID] = x.Value
			}
			c.Counters = slices.Clone(*p.Counters)
			for i := range c.Counters {
				c.Counters[i].Value = value[c.Counters[i].ID]
			}
		}
		if p.Blocks != nil {
			c.Blocks = slices.Clone(*p.Blocks)
		}
		if p.Look != nil {
			c.Look = *p.Look
		}
		return nil
	})
}

// builtIn : ce que Press comprend en plus des compteurs. Aucun compteur ne peut porter ces noms.
var builtIn = []string{"boss", "attempt", "attempt-fix", "clock", "clock-reset"}

// Press change un compteur, par son identifiant, ou : boss (le jeu en cours), attempt (tout repart
// à zéro, sauf les compteurs à garder), attempt-fix (corriger le numéro), clock, clock-reset.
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
		case "attempt":
			c.Attempt += by
			c.Last, c.ElapsedMs, c.Since = "", 0, time.Time{}
			for i := range c.Games {
				c.Games[i].Done = 0
			}
			for i := range c.Counters {
				if !c.Counters[i].Keep {
					c.Counters[i].Value = 0
				}
			}
			if len(c.Games) > 0 {
				c.Current = c.Games[0].ID
			}
		case "attempt-fix":
			c.Attempt += by
		case "clock":
			if c.Since.IsZero() {
				c.Since = m.wall()
			} else {
				c.ElapsedMs, c.Since = c.elapsed(m.wall()), time.Time{}
			}
		case "clock-reset":
			c.ElapsedMs, c.Since = 0, time.Time{}
		default:
			i := slices.IndexFunc(c.Counters, func(x Counter) bool { return x.ID == what })
			if i < 0 {
				return errors.New("ce compteur n’est pas dans ton défi : ajoute-le dans Studio, Scènes OBS")
			}
			c.Counters[i].Value += by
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
	ElapsedMs int64  `json:"elapsedMs"`
	Running   bool   `json:"running"`
	Playing   string `json:"playing"`
}

func (m *Module) shown() (view, int64, <-chan struct{}) {
	playing := ""
	if m.playing != nil {
		playing = m.playing()
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.c.clone()
	return view{Challenge: c, ElapsedMs: c.elapsed(m.wall()), Running: !c.Since.IsZero(), Playing: playing}, m.version, m.changed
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
		if httpx.Decode(w, r, 6<<20, &p) {
			answer(w, m.Set(p))
		}
	})
	add("GET /api/challenge/image", func(w http.ResponseWriter, _ *http.Request) {
		m.mu.Lock()
		defer m.mu.Unlock()
		httpx.Raw(w, map[string]string{"image": m.image})
	})
	add("PUT /api/challenge/image", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Image string `json:"image"` // vide : plus d'image
		}
		if httpx.Decode(w, r, maxPicture+1024, &in) {
			answer(w, m.setPicture(in.Image))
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
