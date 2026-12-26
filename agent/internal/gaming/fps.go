package gaming

// FPS pendant les parties, avec PresentMon (outil libre d'Intel, licence MIT).
// L'agent le télécharge tout seul la première fois (fps_windows.go), puis le lance
// pendant chaque partie : PresentMon écrit une ligne par image affichée, on en tire
// les FPS moyens et le « 1 % low » (les saccades). Windows seulement, et en mode
// administrateur (PresentMon lit les traces du système).

import (
	"bufio"
	"context"
	"encoding/csv"
	"errors"
	"io"
	"math"
	"strconv"
	"strings"
	"sync"
	"time"
)

// États affichés dans la page (Overview.FPS).
const (
	fpsOff        = ""            // pas de partie en cours depuis le démarrage
	fpsInstalling = "installing"  // téléchargement de PresentMon
	fpsRunning    = "running"     // mesure en cours
	fpsNeedsAdmin = "needs_admin" // Hune n'est pas lancé en admin
	fpsNoGamePID  = "no_process"  // jeu détecté mais processus introuvable
	fpsError      = "error"
	fpsUnsupport  = "unsupported" // hors Windows
)

var errFPSUnsupported = errors.New("FPS : Windows seulement")

// FPSStatus : ce que la page sait de la mesure des FPS.
type FPSStatus struct {
	State   string `json:"state"`
	Message string `json:"message"`
}

// frameWindow : images vues depuis la dernière lecture.
// hist range les durées d'image par pas de 0,5 ms (jusqu'à 200 ms) pour le 1 % low.
type frameWindow struct {
	frames int
	ms     float64
	hist   [400]int
}

func (w *frameWindow) add(ms float64) {
	if ms <= 0 || ms > 5000 || math.IsNaN(ms) {
		return
	}
	w.frames++
	w.ms += ms
	b := int(ms * 2)
	if b >= len(w.hist) {
		b = len(w.hist) - 1
	}
	w.hist[b]++
}

func (w *frameWindow) merge(o *frameWindow) {
	w.frames += o.frames
	w.ms += o.ms
	for i, v := range o.hist {
		w.hist[i] += v
	}
}

// fps : images par seconde en moyenne.
func (w *frameWindow) fps() float64 {
	if w.ms <= 0 {
		return 0
	}
	return float64(w.frames) * 1000 / w.ms
}

// low1 : « 1 % low », les FPS des 1 % d'images les plus lentes.
func (w *frameWindow) low1() float64 {
	if w.frames == 0 {
		return 0
	}
	target := int(math.Ceil(float64(w.frames) * 0.01))
	seen := 0
	for b := len(w.hist) - 1; b >= 0; b-- {
		seen += w.hist[b]
		if seen >= target {
			ms := (float64(b) + 0.5) / 2
			return 1000 / ms
		}
	}
	return 0
}

// presentMonCSV lit la sortie de PresentMon : colonnes trouvées par leur nom,
// car elles changent d'une version à l'autre.
type presentMonCSV struct{ pid, ms int }

var frameTimeColumns = []string{"MsBetweenPresents", "FrameTime", "MsBetweenAppStart", "MsBetweenSimulationStart"}

func parseHeader(cols []string) (presentMonCSV, bool) {
	p := presentMonCSV{pid: -1, ms: -1}
	idx := map[string]int{}
	for i, c := range cols {
		idx[strings.TrimSpace(c)] = i
	}
	if i, ok := idx["ProcessID"]; ok {
		p.pid = i
	}
	for _, name := range frameTimeColumns {
		if i, ok := idx[name]; ok {
			p.ms = i
			break
		}
	}
	return p, p.pid >= 0 && p.ms >= 0
}

func (p presentMonCSV) row(cols []string) (pid int32, ms float64, ok bool) {
	if p.pid >= len(cols) || p.ms >= len(cols) {
		return 0, 0, false
	}
	id, err1 := strconv.ParseInt(strings.TrimSpace(cols[p.pid]), 10, 32)
	v, err2 := strconv.ParseFloat(strings.TrimSpace(cols[p.ms]), 64)
	return int32(id), v, err1 == nil && err2 == nil
}

// fpsMonitor lance PresentMon pendant une partie et compte les images des processus du jeu.
type fpsMonitor struct {
	dir string // dossier des outils téléchargés

	mu        sync.Mutex
	status    FPSStatus
	pids      map[int32]bool
	win       frameWindow
	last      second // pour le chiffre en direct (now.go)
	cancel    context.CancelFunc
	lastTry   time.Time
	installed string
}

func newFPSMonitor(dir string) *fpsMonitor { return &fpsMonitor{dir: dir} }

func (f *fpsMonitor) Status() FPSStatus {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.status
}

func (f *fpsMonitor) set(state, msg string) {
	f.mu.Lock()
	f.status = FPSStatus{State: state, Message: msg}
	f.mu.Unlock()
}

// watch suit ces processus (ceux du jeu). Lance PresentMon s'il ne tourne pas.
func (f *fpsMonitor) watch(ctx context.Context, pids []int32) {
	f.mu.Lock()
	f.pids = map[int32]bool{}
	for _, p := range pids {
		f.pids[p] = true
	}
	running := f.cancel != nil
	recent := time.Since(f.lastTry) < 5*time.Minute
	f.mu.Unlock()
	if running {
		return
	}
	if len(pids) == 0 {
		f.set(fpsNoGamePID, "le processus du jeu est introuvable")
		return
	}
	if recent {
		return // dernier essai raté il y a peu : on ne relance pas en boucle
	}
	f.mu.Lock()
	f.lastTry = time.Now()
	f.mu.Unlock()
	if !isElevated() {
		f.set(fpsNeedsAdmin, "relance Hune en admin pour mesurer les FPS")
		return
	}
	ctx, cancel := context.WithCancel(ctx)
	f.mu.Lock()
	f.cancel = cancel // dès maintenant : une longue installation ne doit pas être lancée deux fois
	f.mu.Unlock()
	go f.run(ctx, cancel)
}

func (f *fpsMonitor) run(ctx context.Context, cancel context.CancelFunc) {
	defer func() {
		cancel()
		f.mu.Lock()
		f.cancel = nil
		f.mu.Unlock()
	}()
	f.mu.Lock()
	path := f.installed
	f.mu.Unlock()
	if path == "" {
		f.set(fpsInstalling, "installation de PresentMon…")
		p, err := ensurePresentMon(ctx, f.dir)
		if errors.Is(err, errFPSUnsupported) {
			f.set(fpsUnsupport, err.Error())
			return
		}
		if ctx.Err() != nil { // partie finie pendant l'installation : la prochaine recommencera
			f.mu.Lock()
			f.status, f.lastTry = FPSStatus{}, time.Time{}
			f.mu.Unlock()
			return
		}
		if err != nil {
			f.set(fpsError, "PresentMon : "+err.Error())
			return
		}
		path = p
		f.mu.Lock()
		f.installed = p
		f.mu.Unlock()
	}
	cmd := command(ctx, path, "--output_stdout", "--no_console_stats", "--stop_existing_session", "--session_name", "Hune")
	out, err := cmd.StdoutPipe()
	if err != nil {
		f.set(fpsError, err.Error())
		return
	}
	if err := cmd.Start(); err != nil {
		f.set(fpsError, "PresentMon : "+err.Error())
		return
	}
	f.set(fpsRunning, "")
	f.read(out)
	err = cmd.Wait()
	if ctx.Err() == nil { // arrêt que l'on n'a pas demandé
		msg := "PresentMon s'est arrêté"
		if err != nil {
			msg += " : " + err.Error()
		}
		f.set(fpsError, msg)
	}
}

func (f *fpsMonitor) read(r io.Reader) {
	cr := csv.NewReader(bufio.NewReaderSize(r, 64*1024))
	cr.FieldsPerRecord = -1
	cr.ReuseRecord = true
	var p presentMonCSV
	header := false
	for {
		cols, err := cr.Read()
		if err != nil {
			return
		}
		if !header {
			if p, header = parseHeader(cols); !header {
				continue // ligne d'information avant l'en-tête
			}
			continue
		}
		pid, ms, ok := p.row(cols)
		if !ok {
			continue
		}
		f.mu.Lock()
		if f.pids[pid] {
			f.win.add(ms)
			f.last.add(time.Now(), ms)
		}
		f.mu.Unlock()
	}
}

// take rend les images comptées depuis le dernier appel.
func (f *fpsMonitor) take() (frameWindow, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	w := f.win
	f.win = frameWindow{}
	return w, w.frames > 0
}

// stop arrête PresentMon à la fin de la partie.
func (f *fpsMonitor) stop() {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.cancel != nil {
		f.cancel()
	}
	f.pids, f.win = nil, frameWindow{}
	if f.status.State == fpsRunning || f.status.State == fpsNoGamePID {
		f.status = FPSStatus{}
		f.lastTry = time.Time{} // tout allait bien : la prochaine partie relance tout de suite
	}
}
