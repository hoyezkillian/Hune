// Package panel : le petit panneau de Hune posé par-dessus tout, même un jeu.
//
// La fenêtre vit dans un programme à part (une copie de Hune lancée avec -panel, voir
// window_windows.go) : si elle plante, Hune et le live continuent. Ce fichier la lance, lui
// parle par son entrée et sa sortie, et sert à la page le son et les performances.
package panel

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"reflect"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/mixer"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// États de la fenêtre.
const (
	stateClosed = "closed"
	stateOpen   = "open"  // on clique dedans
	stateKept   = "kept"  // posée par-dessus le jeu, les clics passent au travers
	stateVoice  = "voice" // pareil, le temps d'une phrase dite au micro (package voice)
	// stateArrange : la version discrète, telle qu'en jeu, mais on la déplace et on l'agrandit.
	stateArrange = "arrange"
)

// event : ce que la fenêtre raconte à Hune.
type event struct {
	State string `json:"state,omitempty"`
	// Minimized : le jeu s'est réduit en ouvrant le panneau (plein écran exclusif).
	Minimized *bool  `json:"minimized,omitempty"`
	Place     *spot  `json:"place,omitempty"` // glissée ou agrandie à la souris
	Error     string `json:"error,omitempty"`
	Note      string `json:"note,omitempty"` // pour panel.log, sans rien changer à l'écran
}

// spot : où est la fenêtre, et sa taille.
type spot struct {
	Open bool `json:"open"` // le panneau ouvert ; sinon la version discrète
	Box
}

// order : ce que Hune demande à la fenêtre.
type order struct {
	Do       string    `json:"do,omitempty"` // toggle, open, arrange, keep, close, voice
	Settings *Settings `json:"settings,omitempty"`
	// Boxes : prendre aussi les places et les tailles de Settings. Sinon, la fenêtre garde les
	// siennes : elle sait mieux où on vient de la poser.
	Boxes bool `json:"boxes,omitempty"`
}

// Stats : les performances du PC et du jeu en cours. Un champ nil est inconnu.
type Stats struct {
	CPU     float64  `json:"cpu"`     // en %
	CPUTemp *float64 `json:"cpuTemp"` // en °C, approchée
	RAM     float64  `json:"ram"`
	GPU     *float64 `json:"gpu"`
	GPUTemp *float64 `json:"gpuTemp"` // en °C
	FPS     *float64 `json:"fps"`
	Game    string   `json:"game"`
	// NeedsAdmin : un jeu tourne, mais Windows réserve la mesure des FPS à l'administrateur.
	NeedsAdmin bool `json:"needsAdmin"`
}

type Overview struct {
	Available bool     `json:"available"` // Windows, sur ce PC
	State     string   `json:"state"`
	Minimized bool     `json:"minimized"`
	Error     string   `json:"error"`
	Detail    string   `json:"detail"` // la raison exacte, pour les connaisseurs
	Settings  Settings `json:"settings"`
}

type process interface {
	Send(order) error
	Stop()
}

type Module struct {
	path  string
	stats func(context.Context) Stats
	// start lance une fenêtre ; events reçoit ce qu'elle raconte, done dit qu'elle s'est arrêtée.
	start func(p *pane, s Settings, events func(event), done func()) (process, error)

	mu      sync.Mutex
	s       Settings
	stopped bool
	pane         // le panneau
	side    pane // le chat dans sa propre fenêtre, quand on l'a séparé de la caméra
}

// pane : une fenêtre, dans son programme à part. Tout est protégé par Module.mu.
type pane struct {
	proc      process
	turn      int // numéro de la fenêtre en cours : une ancienne ne parle plus pour la nouvelle
	state     string
	minimized bool
	err       string
	detail    string
	// wish : ce qu'on a demandé en dernier. Si la fenêtre s'arrête juste après, Hune en relance une
	// neuve, une seule fois, avec un autre dossier de navigateur (spare).
	wish  string
	asked time.Time
	spare bool
	tried bool
}

// New lit panel.json. url est l'adresse de la page du panneau, dataDir le dossier de son navigateur.
func New(path, url, dataDir string, stats func(context.Context) Stats) *Module {
	m := &Module{path: path, stats: stats, s: defaults(), pane: pane{state: stateClosed}, side: pane{state: stateClosed}}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("panel.json : %v", err)
		}
	}
	m.s = m.s.clean()
	m.start = func(p *pane, s Settings, events func(event), done func()) (process, error) {
		cfg := setup{URL: url, DataDir: dataDir, Settings: s}
		if p == &m.side {
			cfg.URL, cfg.Side = url+"/chat", true
		}
		if p.spare {
			cfg.DataDir += "-secours"
		}
		return spawn(cfg, events, done)
	}
	return m
}

// setup : ce que la fenêtre lit en premier sur son entrée.
type setup struct {
	URL      string   `json:"url"`
	DataDir  string   `json:"dataDir"`
	Side     bool     `json:"side"` // la fenêtre du chat seul
	Settings Settings `json:"settings"`
}

// Run ferme la fenêtre avec Hune.
func (m *Module) Run(ctx context.Context) {
	<-ctx.Done()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.stopped = true
	for _, p := range []*pane{&m.pane, &m.side} {
		if p.proc != nil {
			p.proc.Stop()
		}
	}
}

// Toggle ouvre le panneau, ou le referme. Appelé par le raccourci clavier.
func (m *Module) Toggle() (string, error) {
	was, err := m.do("toggle")
	if err != nil {
		return "", err
	}
	if was == stateOpen || was == stateArrange {
		return "refermé", nil
	}
	return "ouvert", nil
}

// ShowVoice montre ce que Hune entend et répond, sans prendre la main. Un panneau déjà affiché
// reste tel quel ; sinon, la page le referme d'elle-même après la réponse.
//
// Elle attend que la phrase soit vraiment à l'écran. Si rien ne vient dans les temps, elle renonce
// et rend une erreur : l'appelant répond alors autrement.
func (m *Module) ShowVoice() error {
	if _, err := m.do("voice"); err != nil {
		return err
	}
	return m.waitShown(voiceWait)
}

// voiceWait : la première ouverture lance le moteur d'Edge, ce qui prend une à trois secondes.
const voiceWait = 5 * time.Second

func (m *Module) waitShown(limit time.Duration) error {
	for end := time.Now().Add(limit); ; time.Sleep(30 * time.Millisecond) {
		m.mu.Lock()
		state, gone := m.state, m.proc == nil
		m.mu.Unlock()
		if state != stateClosed {
			return nil
		}
		if gone || time.Now().After(end) {
			_, _ = m.send("close")
			return errors.New("le panneau ne s’est pas affiché")
		}
	}
}

func (m *Module) do(what string) (was string, err error) {
	if !Supported {
		return "", errors.New("le panneau s’affiche sur un PC Windows")
	}
	return m.send(what)
}

func (m *Module) send(what string) (was string, err error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.sendLocked(&m.pane, what)
}

func (m *Module) sendLocked(p *pane, what string) (was string, err error) {
	was = p.state
	p.wish, p.asked, p.tried = what, time.Now(), false
	if what == "toggle" {
		p.wish = "open"
	}
	if what == "close" || what == "toggle" && (was == stateOpen || was == stateArrange) {
		p.wish = ""
	}
	for range 2 {
		if p.proc == nil {
			if what == "close" {
				return was, nil
			}
			if err = m.startLocked(p); err != nil {
				return was, err
			}
		}
		if err = p.proc.Send(order{Do: what}); err == nil {
			return was, nil
		}
		p.proc = nil // elle vient de s'arrêter toute seule : en lancer une autre
		was = stateClosed
		if what == "toggle" {
			p.wish = "open"
		}
	}
	return was, err
}

func (m *Module) startLocked(p *pane) error {
	p.turn++
	turn := p.turn
	p.state, p.minimized, p.err, p.detail = stateClosed, false, "", ""
	proc, err := m.start(p, m.s, func(e event) { m.heard(p, turn, e) }, func() { m.ended(p, turn) })
	if err != nil {
		return err
	}
	p.proc = proc
	return nil
}

func (m *Module) heard(p *pane, turn int, e event) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if turn != p.turn {
		return
	}
	if e.State != "" {
		p.state = e.State
		if e.State == stateClosed || e.State == stateKept && p.wish != "keep" {
			p.wish = "" // refermé : c'est ce que la personne voulait
		}
		if p == &m.pane {
			m.followLocked()
		}
	}
	if e.Note != "" {
		m.logLocked(e.Note)
	}
	if e.Minimized != nil {
		p.minimized = *e.Minimized
	}
	if e.Error != "" {
		p.err, p.detail = e.Error, e.Note
	}
	if e.Place != nil {
		m.s.put(p == &m.side, *e.Place)
		m.s = m.s.clean()
		if err := m.saveLocked(); err != nil {
			log.Printf("panel.json : %v", err)
		}
	}
}

// followLocked : la fenêtre du chat suit le panneau. Elle se range et s'agrandit en même temps que
// lui, et disparaît avec lui.
func (m *Module) followLocked() {
	want := "close"
	if m.s.split() {
		switch m.state {
		case stateOpen, stateKept:
			want = "keep"
		case stateArrange:
			want = "arrange"
		}
	}
	if want == "close" && m.side.state == stateClosed && m.side.wish == "" ||
		want == "keep" && m.side.state == stateKept || want == "arrange" && m.side.state == stateArrange {
		return
	}
	if _, err := m.sendLocked(&m.side, want); err != nil {
		log.Printf("chat séparé : %v", err)
	}
}

func (m *Module) ended(p *pane, turn int) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if turn != p.turn {
		return
	}
	p.proc, p.state = nil, stateClosed
	if p.wish == "" || p.tried || m.stopped || time.Since(p.asked) > 30*time.Second {
		if p == &m.pane {
			m.followLocked()
		}
		return
	}
	p.tried, p.spare = true, true
	m.logLocked("window stopped, starting a new one")
	why, detail := p.err, p.detail
	if err := m.startLocked(p); err != nil {
		p.err, p.detail = why, detail
		return
	}
	_ = p.proc.Send(order{Do: p.wish})
}

// logLocked écrit dans panel.log, à côté des réglages : de quoi comprendre une panne sur un PC
// qu'on ne voit pas. Le fichier repart de zéro quand il devient gros.
func (m *Module) logLocked(line string) {
	path := strings.TrimSuffix(m.path, ".json") + ".log"
	mode := os.O_APPEND
	if st, err := os.Stat(path); err == nil && st.Size() > 64<<10 {
		mode = os.O_TRUNC
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|mode, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s %s\n", time.Now().Format("2006-01-02 15:04:05"), line)
}

func (m *Module) Overview() Overview {
	m.mu.Lock()
	defer m.mu.Unlock()
	ov := Overview{Available: Supported, State: m.state, Minimized: m.minimized, Error: m.err, Detail: m.detail, Settings: m.s}
	if ov.Error == "" {
		ov.Error, ov.Detail = m.side.err, m.side.detail
	}
	return ov
}

// Update applique un changement, l'enregistre et le montre tout de suite.
func (m *Module) Update(c Change) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	old := m.s
	boxes := m.s.apply(c)
	if reflect.DeepEqual(old, m.s) {
		return nil
	}
	if err := m.saveLocked(); err != nil {
		m.s = old
		return errors.New("impossible d’enregistrer")
	}
	s := m.s
	var err error
	for _, p := range []*pane{&m.pane, &m.side} {
		if p.proc != nil {
			err = errors.Join(err, p.proc.Send(order{Settings: &s, Boxes: boxes}))
		}
	}
	m.followLocked()
	return err
}

// Arrange montre la version discrète telle qu'en jeu, à déplacer et à agrandir à la souris.
func (m *Module) Arrange() error {
	yes := true
	if err := m.Update(Change{Keep: &yes}); err != nil {
		return err
	}
	_, err := m.do("arrange")
	return err
}

func (m *Module) saveLocked() error {
	b, _ := json.MarshalIndent(m.s, "", "  ")
	return safefile.Write(m.path, b, 0o600)
}

// Now : ce que le panneau relit chaque seconde. Sound est absent quand la page n'en a pas besoin.
type Now struct {
	Stats Stats        `json:"stats"`
	Sound *mixer.State `json:"sound"`
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/panel", func(w http.ResponseWriter, _ *http.Request) { httpx.JSON(w, m.Overview()) })
	add("PUT /api/panel", func(w http.ResponseWriter, r *http.Request) {
		var c Change
		if !httpx.Decode(w, r, 4096, &c) {
			return
		}
		if err := m.Update(c); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		httpx.JSON(w, m.Overview())
	})
	add("POST /api/panel/open", func(w http.ResponseWriter, _ *http.Request) { m.reply(w, "open") })
	add("POST /api/panel/keep", func(w http.ResponseWriter, _ *http.Request) { m.reply(w, "keep") })
	add("POST /api/panel/arrange", func(w http.ResponseWriter, _ *http.Request) {
		if err := m.Arrange(); err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/panel/close", func(w http.ResponseWriter, _ *http.Request) { m.reply(w, "close") })
	add("GET /api/panel/now", func(w http.ResponseWriter, r *http.Request) {
		now := Now{Stats: m.stats(r.Context())}
		if r.URL.Query().Get("sound") == "1" {
			if st, err := mixer.Read(); err == nil {
				now.Sound = &st
			}
		}
		httpx.JSON(w, now)
	})
	add("PUT /api/panel/sound", func(w http.ResponseWriter, r *http.Request) {
		var c mixer.Change
		if !httpx.Decode(w, r, 1024, &c) {
			return
		}
		if err := mixer.Set(c); err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func (m *Module) reply(w http.ResponseWriter, what string) {
	if _, err := m.do(what); err != nil {
		httpx.Error(w, http.StatusBadGateway, err.Error())
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// readLines lit un objet JSON par ligne, jusqu'à la fermeture de r. Une ligne illisible est ignorée.
func readLines[T any](r io.Reader, f func(T)) {
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		var v T
		if json.Unmarshal(sc.Bytes(), &v) == nil {
			f(v)
		}
	}
}

// ── Place sur l'écran ──

type area struct{ Left, Top, Right, Bottom int32 }

const margin = 16 // en pixels d'un écran à 100 %

// place donne le coin haut gauche d'une fenêtre w×h dans l'écran, bord compris.
func place(screen area, w, h, gap int32, x, y float64) (left, top int32) {
	free := func(from, to, size int32) int32 { return max(0, to-from-size-2*gap) }
	return screen.Left + gap + int32(float64(free(screen.Left, screen.Right, w))*x+0.5),
		screen.Top + gap + int32(float64(free(screen.Top, screen.Bottom, h))*y+0.5)
}

// placeOf est l'inverse de place : où la fenêtre a été glissée. Près d'un bord, elle s'y colle.
func placeOf(screen area, w, h, gap, left, top int32) (x, y float64) {
	part := func(pos, from, to, size int32) float64 {
		free := to - from - size - 2*gap
		if free <= 0 {
			return 0
		}
		switch v := fraction(float64(pos-from-gap) / float64(free)); {
		case v < 0.04:
			return 0
		case v > 0.96:
			return 1
		default:
			return v
		}
	}
	return part(left, screen.Left, screen.Right, w), part(top, screen.Top, screen.Bottom, h)
}
