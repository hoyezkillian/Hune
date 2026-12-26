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
	"math"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/mixer"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Settings : gardés dans panel.json.
type Settings struct {
	// Keep : en refermant le panneau, une version discrète reste affichée pendant qu'on joue.
	Keep bool `json:"keep"`
	// KeepChat : cette version montre aussi le chat Twitch.
	KeepChat bool `json:"keepChat"`
	// Hidden : invisible dans les captures d'écran, donc pour les spectateurs d'un live.
	Hidden bool `json:"hidden"`
	// X, Y : place sur l'écran, de 0 (gauche, haut) à 1 (droite, bas).
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

func (s Settings) clean() Settings {
	s.X, s.Y = fraction(s.X), fraction(s.Y)
	return s
}

func fraction(v float64) float64 {
	if math.IsNaN(v) {
		return 0
	}
	return min(1, max(0, v))
}

// États de la fenêtre.
const (
	stateClosed = "closed"
	stateOpen   = "open"  // on clique dedans
	stateKept   = "kept"  // posée par-dessus le jeu, les clics passent au travers
	stateVoice  = "voice" // pareil, le temps d'une phrase dite au micro (package voice)
)

// event : ce que la fenêtre raconte à Hune.
type event struct {
	State string `json:"state,omitempty"`
	// Minimized : le jeu s'est réduit en ouvrant le panneau (plein écran exclusif).
	Minimized *bool    `json:"minimized,omitempty"`
	X         *float64 `json:"x,omitempty"`
	Y         *float64 `json:"y,omitempty"`
	Error     string   `json:"error,omitempty"`
	Note      string   `json:"note,omitempty"` // pour panel.log, sans rien changer à l'écran
}

// order : ce que Hune demande à la fenêtre.
type order struct {
	Do       string    `json:"do,omitempty"` // toggle, open, close, voice
	Settings *Settings `json:"settings,omitempty"`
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
	// start lance la fenêtre ; events reçoit ce qu'elle raconte, done dit qu'elle s'est arrêtée.
	start func(s Settings, events func(event), done func()) (process, error)

	mu        sync.Mutex
	s         Settings
	proc      process
	turn      int // numéro de la fenêtre en cours : une ancienne ne parle plus pour la nouvelle
	state     string
	minimized bool
	err       string
	detail    string
	// wish : ce qu'on a demandé en dernier. Si la fenêtre s'arrête juste après, Hune en relance une
	// neuve, une seule fois, avec un autre dossier de navigateur (spare).
	wish    string
	asked   time.Time
	spare   bool
	tried   bool
	stopped bool
}

// New lit panel.json. url est l'adresse de la page du panneau, dataDir le dossier de son navigateur.
func New(path, url, dataDir string, stats func(context.Context) Stats) *Module {
	m := &Module{path: path, stats: stats, state: stateClosed, s: Settings{Keep: true, KeepChat: true, Hidden: true, X: 1, Y: 0}}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("panel.json : %v", err)
		}
		m.s = m.s.clean()
	}
	m.start = func(s Settings, events func(event), done func()) (process, error) {
		dir := dataDir
		if m.spare {
			dir += "-secours"
		}
		return spawn(url, dir, s, events, done)
	}
	return m
}

// Run ferme la fenêtre avec Hune.
func (m *Module) Run(ctx context.Context) {
	<-ctx.Done()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.stopped = true
	if m.proc != nil {
		m.proc.Stop()
	}
}

// Toggle ouvre le panneau, ou le referme. Appelé par le raccourci clavier.
func (m *Module) Toggle() (string, error) {
	was, err := m.do("toggle")
	if err != nil {
		return "", err
	}
	if was == stateOpen {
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
	was = m.state
	m.wish, m.asked, m.tried = what, time.Now(), false
	if what == "toggle" {
		m.wish = "open"
	}
	if what == "close" || what == "toggle" && was == stateOpen {
		m.wish = ""
	}
	for range 2 {
		if m.proc == nil {
			if what == "close" {
				return was, nil
			}
			if err = m.startLocked(); err != nil {
				return was, err
			}
		}
		if err = m.proc.Send(order{Do: what}); err == nil {
			return was, nil
		}
		m.proc = nil // elle vient de s'arrêter toute seule : en lancer une autre
		was = stateClosed
		if what == "toggle" {
			m.wish = "open"
		}
	}
	return was, err
}

func (m *Module) startLocked() error {
	m.turn++
	turn := m.turn
	m.state, m.minimized, m.err, m.detail = stateClosed, false, "", ""
	p, err := m.start(m.s, func(e event) { m.heard(turn, e) }, func() { m.ended(turn) })
	if err != nil {
		return err
	}
	m.proc = p
	return nil
}

func (m *Module) heard(turn int, e event) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if turn != m.turn {
		return
	}
	if e.State != "" {
		m.state = e.State
		if e.State != stateOpen && e.State != stateVoice {
			m.wish = "" // refermé : c'est ce que la personne voulait
		}
	}
	if e.Note != "" {
		m.logLocked(e.Note)
	}
	if e.Minimized != nil {
		m.minimized = *e.Minimized
	}
	if e.Error != "" {
		m.err, m.detail = e.Error, e.Note
	}
	if e.X != nil && e.Y != nil {
		m.s.X, m.s.Y = fraction(*e.X), fraction(*e.Y)
		if err := m.saveLocked(); err != nil {
			log.Printf("panel.json : %v", err)
		}
	}
}

func (m *Module) ended(turn int) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if turn != m.turn {
		return
	}
	m.proc, m.state = nil, stateClosed
	if m.wish == "" || m.tried || m.stopped || time.Since(m.asked) > 30*time.Second {
		return
	}
	m.tried, m.spare = true, true
	m.logLocked("window stopped, starting a new one")
	why, detail := m.err, m.detail
	if err := m.startLocked(); err != nil {
		m.err, m.detail = why, detail
		return
	}
	_ = m.proc.Send(order{Do: m.wish})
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
	return Overview{Available: Supported, State: m.state, Minimized: m.minimized, Error: m.err, Detail: m.detail, Settings: m.s}
}

// Change : un champ nil reste comme il est.
type Change struct {
	Keep     *bool `json:"keep"`
	KeepChat *bool `json:"keepChat"`
	Hidden   *bool `json:"hidden"`
}

func (m *Module) Update(c Change) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	old := m.s
	for _, f := range []struct {
		to   *bool
		from *bool
	}{{&m.s.Keep, c.Keep}, {&m.s.KeepChat, c.KeepChat}, {&m.s.Hidden, c.Hidden}} {
		if f.from != nil {
			*f.to = *f.from
		}
	}
	if err := m.saveLocked(); err != nil {
		m.s = old
		return errors.New("impossible d’enregistrer")
	}
	if m.proc != nil {
		s := m.s
		return m.proc.Send(order{Settings: &s})
	}
	return nil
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
		if !httpx.Decode(w, r, 1024, &c) {
			return
		}
		if err := m.Update(c); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		httpx.JSON(w, m.Overview())
	})
	add("POST /api/panel/open", func(w http.ResponseWriter, _ *http.Request) { m.reply(w, "open") })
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
