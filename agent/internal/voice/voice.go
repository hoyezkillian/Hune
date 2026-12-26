// Package voice : parler à l'Assistant au lieu d'écrire.
//
// Hune ouvre le micro quand on clique sur le bouton de la page ou qu'on appuie sur le raccourci
// clavier, jamais tout seul. Il écoute une phrase, s'arrête au silence (ear.go), puis Whisper
// l'écrit sur ce PC (write.go) : la voix ne part pas sur Internet et n'est gardée nulle part.
// La page à qui la phrase est destinée vient la chercher et la traite comme si on l'avait tapée.
package voice

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Settings : gardés dans voice.json.
type Settings struct {
	// On : le micro peut servir. Coupé tant que la personne ne l'a pas activé.
	On bool `json:"on"`
	// Model : "precise" (466 Mo, conseillé) ou "fast" (142 Mo, pour un PC modeste).
	Model string `json:"model"`
	// Device : le nom du micro, "" pour celui choisi dans Windows.
	Device string `json:"device"`
	// Sound : un petit son quand le raccourci allume et coupe le micro.
	Sound bool `json:"sound"`
}

var models = []string{"precise", "fast"}

// Phases de l'écoute.
const (
	idle       = "idle"
	installing = "installing"
	listening  = "listening"
	writing    = "writing"
)

// Panel : la phrase est pour le panneau par-dessus le jeu, et non pour une page de Hune.
const Panel = "panel"

// State : ce que la page suit en direct.
type State struct {
	V         int64  `json:"v"`         // change à chaque nouveauté
	Available bool   `json:"available"` // Windows, sur ce PC
	On        bool   `json:"on"`        // activé et installé : prêt à écouter
	Phase     string `json:"phase"`
	// Step, Progress : où en est l'installation.
	Step     string  `json:"step"`
	Progress float64 `json:"progress"`
	Level    float64 `json:"level"` // force de la voix, de 0 à 1
	ID       int64   `json:"id"`    // numéro de l'écoute
	Target   string  `json:"target"`
	Ready    bool    `json:"ready"` // une phrase attend sa page
	Error    string  `json:"error"`
}

type Overview struct {
	State    State    `json:"state"`
	Settings Settings `json:"settings"`
	Devices  []string `json:"devices"`
}

// Deps : ce que Hune prête à ce module.
type Deps struct {
	Local bool // la page est forcément sur ce PC : jamais de micro allumé à distance
	// Whisper donne les fichiers installés pour ce modèle ; Install télécharge ceux qui manquent.
	Whisper func(model string) (Files, bool)
	Install func(ctx context.Context, model string, step func(text string, progress float64)) error
	// Names : applis ouvertes, scènes… que la personne risque de citer. Reste sur ce PC.
	Names func(ctx context.Context) []string
	// ShowPanel affiche le panneau par-dessus le jeu, sans prendre la main.
	ShowPanel func()
}

// mic donne le son par petits morceaux de 50 ms, en 16 kHz mono.
type mic interface {
	Read() ([]int16, error)
	Close()
}

const (
	maxListen = 25 * time.Second
	keepText  = time.Minute // une phrase que personne ne vient chercher est oubliée
	pollFor   = 20 * time.Second
)

type Module struct {
	path string
	deps Deps
	open func(device string) (mic, error) // nil : pas de micro possible sur ce système
	// write écrit ce qui est dit. Les tests le remplacent.
	write func(ctx context.Context, samples []int16, model string) (string, error)

	mu      sync.Mutex
	s       Settings
	st      State
	text    string
	stop    chan struct{}      // fermé : la phrase est finie
	cancel  context.CancelFunc // tout oublier
	changed chan struct{}      // fermé à chaque nouveauté
	pages   map[string]*page
}

// page : une page Assistant qui suit l'écoute.
type page struct {
	watching int // demandes en cours, page au premier plan
	seen     time.Time
}

func New(path string, d Deps) *Module {
	m := &Module{path: path, deps: d, open: openMic, changed: make(chan struct{}), pages: map[string]*page{},
		s: Settings{Model: models[0], Sound: true}, st: State{V: time.Now().UnixMilli(), Phase: idle}}
	m.write = m.transcribe
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("voice.json : %v", err)
		}
		if !slices.Contains(models, m.s.Model) {
			m.s.Model = models[0]
		}
	}
	return m
}

func (m *Module) available() bool { return m.open != nil && m.deps.Local }

func (m *Module) usableLocked() bool {
	if !m.available() || !m.s.On {
		return false
	}
	_, ok := m.deps.Whisper(m.s.Model)
	return ok
}

func (m *Module) stateLocked() State {
	st := m.st
	st.Available, st.On, st.Ready = m.available(), m.usableLocked(), m.text != ""
	return st
}

// State : où en est l'écoute.
func (m *Module) State() State {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.stateLocked()
}

func (m *Module) bumpLocked() {
	m.st.V++
	close(m.changed)
	m.changed = make(chan struct{})
}

// Toggle allume le micro, ou dit que la phrase est finie. target : la page qui aura la phrase.
func (m *Module) Toggle(target string) (string, error) {
	return m.toggle(target, false)
}

// Shortcut : la même chose depuis le clavier ou le Stream Deck. La phrase va à la page Assistant
// si on la regarde, sinon au panneau par-dessus le jeu.
func (m *Module) Shortcut() (string, error) {
	m.mu.Lock()
	target := Panel
	for id, p := range m.pages {
		if p.watching > 0 || time.Since(p.seen) < 1500*time.Millisecond {
			target = id
		}
	}
	m.mu.Unlock()
	return m.toggle(target, true)
}

func (m *Module) toggle(target string, fromKey bool) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	switch m.st.Phase {
	case listening:
		select {
		case <-m.stop:
		default:
			close(m.stop)
		}
		return "micro coupé", nil
	case writing:
		return "Hune écrit ta phrase", nil
	case installing:
		return "", errors.New("le micro s’installe encore : réessaie dans un instant")
	}
	if !m.available() {
		return "", errors.New("le micro marche quand Hune est ouvert sur un PC Windows")
	}
	if !m.usableLocked() {
		return "", errors.New("active d’abord le micro dans Réglages, Intelligence artificielle")
	}
	ctx, cancel := context.WithCancel(context.Background())
	m.stop, m.cancel, m.text = make(chan struct{}), cancel, ""
	m.st = State{V: m.st.V, Phase: listening, ID: m.st.ID + 1, Target: target}
	m.bumpLocked()
	go m.session(ctx, m.st.ID, m.stop, m.s, fromKey)
	if target == Panel && m.deps.ShowPanel != nil {
		go m.deps.ShowPanel()
	}
	return "Hune t’écoute", nil
}

// Cancel oublie ce qui vient d'être dit.
func (m *Module) Cancel() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.cancel == nil || m.st.Phase != listening && m.st.Phase != writing {
		return
	}
	m.cancel()
	m.st.Phase, m.st.Level = idle, 0
	m.bumpLocked()
}

// session : une écoute, du premier mot à la phrase écrite.
func (m *Module) session(ctx context.Context, id int64, stop <-chan struct{}, s Settings, fromKey bool) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	beep := func(on bool) {
		if fromKey && s.Sound {
			playTone(on)
		}
	}
	samples, err := m.listen(ctx, id, stop, s.Device, func() { beep(true) })
	if ctx.Err() != nil {
		return // annulé
	}
	beep(false)
	text := ""
	if err == nil {
		m.set(id, func() { m.st.Phase, m.st.Level = writing, 0 })
		if text, err = m.write(ctx, samples, s.Model); err == nil && text == "" {
			err = errors.New("Je n’ai pas compris. Réessaie, un peu plus près du micro.")
		}
		if ctx.Err() != nil {
			return
		}
	}
	m.set(id, func() {
		m.st.Phase, m.st.Level, m.text = idle, 0, text
		if err != nil {
			m.st.Error = err.Error()
		}
	})
	time.AfterFunc(keepText, func() {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.st.ID == id {
			m.text = ""
		}
	})
}

// set change l'état de cette écoute, si elle n'a pas été annulée ou remplacée.
func (m *Module) set(id int64, f func()) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.st.ID != id || m.st.Phase == idle {
		return
	}
	f()
	m.bumpLocked()
}

// listen enregistre jusqu'au silence, au deuxième appui ou à la limite.
func (m *Module) listen(ctx context.Context, id int64, stop <-chan struct{}, device string, started func()) ([]int16, error) {
	in, err := m.open(device)
	if err != nil {
		return nil, err
	}
	defer in.Close()
	started()
	var e ear
	var out []int16
	peak := 0.0
	for n := 0; len(out) < int(maxListen.Seconds())*rate; n++ {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-stop:
			return out, e.verdict(true)
		default:
		}
		part, err := in.Read()
		if err != nil {
			return nil, err
		}
		out = append(out, part...)
		over := e.hear(part)
		peak = max(peak, e.level)
		if n%4 == 3 { // cinq fois par seconde suffisent pour l'œil
			level := loudness(peak)
			peak = 0
			m.set(id, func() { m.st.Level = level })
		}
		if over {
			return out, e.verdict(false)
		}
	}
	return out, e.verdict(false)
}

// Take donne la phrase à sa page, une seule fois.
func (m *Module) Take(id int64, target string) (string, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.text == "" || m.st.ID != id || m.st.Target != target {
		return "", false
	}
	text := m.text
	m.text = ""
	m.bumpLocked()
	return text, true
}

// Install télécharge ce qu'il faut, puis active le micro.
func (m *Module) Install(model string) error {
	if !slices.Contains(models, model) {
		return errors.New("modèle inconnu")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.available() {
		return errors.New("le micro marche quand Hune est ouvert sur un PC Windows")
	}
	if m.st.Phase != idle {
		return errors.New("le micro est déjà occupé : réessaie dans un instant")
	}
	m.st = State{V: m.st.V, ID: m.st.ID + 1, Phase: installing}
	id := m.st.ID
	m.bumpLocked()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
		defer cancel()
		err := m.deps.Install(ctx, model, func(text string, progress float64) {
			m.set(id, func() {
				if text != "" {
					m.st.Step = text
				}
				if progress >= 0 {
					m.st.Progress = min(progress, 1)
				}
			})
		})
		m.set(id, func() {
			m.st.Phase, m.st.Step = idle, ""
			if err == nil {
				next := m.s
				next.On, next.Model = true, model
				err = m.saveLocked(next)
			}
			if err != nil {
				m.st.Error = "Le micro n’a pas pu s’installer. Regarde ta connexion Internet, puis réessaie."
				log.Printf("micro : %v", err)
			}
		})
	}()
	return nil
}

// Change : un champ nil reste comme il est.
type Change struct {
	On     *bool   `json:"on"`
	Device *string `json:"device"`
	Sound  *bool   `json:"sound"`
}

func (m *Module) Update(c Change) error {
	m.mu.Lock()
	next := m.s
	if c.On != nil {
		next.On = *c.On
	}
	if c.Device != nil {
		next.Device = *c.Device
	}
	if c.Sound != nil {
		next.Sound = *c.Sound
	}
	err := m.saveLocked(next)
	if err == nil {
		m.bumpLocked()
	}
	m.mu.Unlock()
	if err == nil && !next.On {
		m.Cancel()
	}
	return err
}

func (m *Module) saveLocked(next Settings) error {
	b, _ := json.MarshalIndent(next, "", "  ")
	if err := safefile.Write(m.path, b, 0o600); err != nil {
		return errors.New("impossible d’enregistrer")
	}
	m.s = next
	return nil
}

// wait attend une nouveauté depuis la version v. Une page Assistant au premier plan se fait
// connaître en même temps : c'est à elle que le raccourci parlera.
func (m *Module) wait(ctx context.Context, v int64, client string, front bool) State {
	m.mu.Lock()
	if front && client != "" && client != Panel {
		for id, p := range m.pages {
			if p.watching == 0 && time.Since(p.seen) > time.Minute {
				delete(m.pages, id)
			}
		}
		p := m.pages[client]
		if p == nil {
			p = &page{}
			m.pages[client] = p
		}
		p.watching++
		defer func() {
			m.mu.Lock()
			p.watching--
			p.seen = time.Now()
			if ctx.Err() != nil { // la page s'est fermée, ou n'est plus au premier plan
				p.seen = time.Time{}
			}
			m.mu.Unlock()
		}()
	}
	st, changed := m.stateLocked(), m.changed
	m.mu.Unlock()
	if st.V != v {
		return st
	}
	t := time.NewTimer(pollFor)
	defer t.Stop()
	select {
	case <-changed:
	case <-t.C:
	case <-ctx.Done():
	}
	return m.State()
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/voice", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		v, _ := strconv.ParseInt(q.Get("v"), 10, 64)
		client := q.Get("client")
		if len(client) > 40 {
			client = ""
		}
		httpx.JSON(w, m.wait(r.Context(), v, client, q.Get("front") == "1"))
	})
	add("GET /api/voice/settings", func(w http.ResponseWriter, _ *http.Request) {
		m.mu.Lock()
		ov := Overview{State: m.stateLocked(), Settings: m.s, Devices: []string{}}
		m.mu.Unlock()
		if ov.State.Available {
			ov.Devices = append(ov.Devices, mics.Last()...)
		}
		httpx.JSON(w, ov)
	})
	add("PUT /api/voice/settings", func(w http.ResponseWriter, r *http.Request) {
		var c Change
		if !httpx.Decode(w, r, 1024, &c) {
			return
		}
		if err := m.Update(c); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/voice/install", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Model string `json:"model"`
		}
		if !httpx.Decode(w, r, 256, &in) {
			return
		}
		if err := m.Install(in.Model); err != nil {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})
	add("POST /api/voice/toggle", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Client string `json:"client"`
		}
		if !httpx.Decode(w, r, 256, &in) {
			return
		}
		if in.Client == "" || len(in.Client) > 40 {
			httpx.Error(w, http.StatusBadRequest, "page inconnue")
			return
		}
		if _, err := m.Toggle(in.Client); err != nil {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/voice/cancel", func(w http.ResponseWriter, _ *http.Request) {
		m.Cancel()
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/voice/take", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID     int64  `json:"id"`
			Client string `json:"client"`
		}
		if !httpx.Decode(w, r, 256, &in) {
			return
		}
		text, ok := m.Take(in.ID, in.Client)
		httpx.Raw(w, map[string]any{"text": text, "ok": ok}) // les mots de la personne ne se traduisent pas
	})
}
