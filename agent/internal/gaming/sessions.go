package gaming

// Sessions de jeu détectées toutes seules : toutes les 20 s, l'agent regarde quel
// jeu Steam tourne (registre de Steam sous Windows, sinon le dossier du processus).
// Pendant la partie, il garde la charge CPU, la RAM et, s'il y a une carte NVIDIA,
// la charge et la température du GPU. Rien à régler.

import (
	"context"
	"database/sql"
	"log"
	"math"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Session : une partie, du lancement à la fermeture du jeu.
type Session struct {
	ID      string    `json:"id"`
	AppID   int       `json:"appId"`
	Name    string    `json:"name"`
	Start   time.Time `json:"start"`
	End     time.Time `json:"end"` // dernière mesure (en cours : il y a moins de 20 s)
	Minutes int       `json:"minutes"`
	Live    bool      `json:"live"` // partie en cours
	CPUAvg  float64   `json:"cpuAvg"`
	CPUMax  float64   `json:"cpuMax"`
	RAMMax  float64   `json:"ramMax"` // en %
	// null quand aucune carte NVIDIA n'a répondu (nvidia-smi absent)
	GPUAvg     *float64 `json:"gpuAvg"`
	GPUMax     *float64 `json:"gpuMax"`
	GPUTempMax *float64 `json:"gpuTempMax"`
	// null sans mesure des FPS (PresentMon : Windows, mode admin)
	FPSAvg *float64 `json:"fpsAvg"`
	FPSLow *float64 `json:"fpsLow"` // « 1 % low » : les saccades
	FPSNow *float64 `json:"fpsNow"` // 20 dernières secondes (partie en cours)

	frames              frameWindow
	samples, gpuSamples int
	cpuSum, gpuSum      float64
}

// Sample : une mesure de la machine pendant la partie.
type Sample struct {
	CPU, RAM     float64 // en %
	GPU, GPUTemp float64 // en % et en °C
	HasGPU       bool
	Frames       *frameWindow // images comptées par PresentMon depuis la mesure précédente
}

const (
	pollEvery   = 20 * time.Second
	flushEvery  = time.Minute
	minDuration = time.Minute // une partie plus courte n'est pas gardée (lancement raté)
)

// tracker suit la partie en cours. Logique sans disque ni système, testée dans sessions_test.go.
type tracker struct{ cur *Session }

// step reçoit le jeu détecté (0 = aucun) et renvoie la partie qui vient de se terminer, s'il y en a une.
func (t *tracker) step(now time.Time, appID int, name string, s Sample) (ended *Session) {
	if t.cur != nil && t.cur.AppID != appID {
		ended = t.close()
	}
	if appID == 0 {
		return ended
	}
	if t.cur == nil {
		t.cur = &Session{ID: newID(), AppID: appID, Name: name, Start: now, End: now, Live: true}
	}
	c := t.cur
	c.End = now
	c.Minutes = int(now.Sub(c.Start) / time.Minute)
	c.samples++
	c.cpuSum += s.CPU
	c.CPUAvg, c.CPUMax = round1(c.cpuSum/float64(c.samples)), round1(math.Max(c.CPUMax, s.CPU))
	c.RAMMax = round1(math.Max(c.RAMMax, s.RAM))
	if s.HasGPU {
		c.gpuSamples++
		c.gpuSum += s.GPU
		avg := round1(c.gpuSum / float64(c.gpuSamples))
		c.GPUAvg = &avg
		c.GPUMax = maxPtr(c.GPUMax, s.GPU)
		c.GPUTempMax = maxPtr(c.GPUTempMax, s.GPUTemp)
	}
	c.FPSNow = nil
	if s.Frames != nil && s.Frames.frames > 0 {
		c.frames.merge(s.Frames)
		now, avg, low := round1(s.Frames.fps()), round1(c.frames.fps()), round1(c.frames.low1())
		c.FPSNow, c.FPSAvg, c.FPSLow = &now, &avg, &low
	}
	return ended
}

func (t *tracker) close() *Session {
	c := t.cur
	t.cur = nil
	if c == nil {
		return nil
	}
	c.Live, c.FPSNow = false, nil
	return c
}

func maxPtr(p *float64, v float64) *float64 {
	if p != nil && *p >= v {
		return p
	}
	v = round1(v)
	return &v
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }

// TrackSessions tourne tant que l'agent tourne. sample donne la charge CPU et la RAM en %.
func (m *Module) TrackSessions(ctx context.Context, sample func() (cpu, ram float64)) {
	if m.store == nil {
		return
	}
	tick := time.NewTicker(pollEvery)
	defer tick.Stop()
	var t tracker
	var lastFlush time.Time
	gpu := newGPUReader()
	fps := m.fps
	save := func(ctx context.Context, s *Session) {
		if s.End.Sub(s.Start) < minDuration {
			m.store.DeleteSession(ctx, s.ID)
			return
		}
		if err := m.store.SaveSession(ctx, *s); err != nil {
			log.Printf("sessions de jeu : %v", err)
		}
	}
	for {
		select {
		case <-ctx.Done():
			fps.stop()
			if s := t.close(); s != nil {
				save(context.Background(), s) // ctx est annulé : on enregistre quand même la fin de partie
			}
			return
		case <-tick.C:
		}
		m.mu.Lock()
		lib := m.library
		m.mu.Unlock()

		appID := runningAppID()
		if appID == 0 {
			appID = gameFromProcesses(ctx, lib)
		}
		var s Sample
		if appID != 0 {
			s.CPU, s.RAM = sample()
			s.GPU, s.GPUTemp, s.HasGPU = gpu.read(ctx)
			fps.watch(ctx, gamePIDs(ctx, installDirOf(lib, appID)))
			if w, ok := fps.take(); ok {
				s.Frames = &w
			}
		} else if t.cur != nil {
			fps.stop()
		}
		now := time.Now().UTC()
		if ended := t.step(now, appID, m.nameOf(ctx, appID), s); ended != nil {
			save(ctx, ended)
		}
		if t.cur != nil && now.Sub(lastFlush) >= flushEvery {
			lastFlush = now
			if t.cur.End.Sub(t.cur.Start) >= minDuration {
				save(ctx, t.cur) // gardée au fil de l'eau : un arrêt brutal ne perd qu'une minute
			}
		}
		m.mu.Lock()
		if t.cur != nil {
			c := *t.cur
			m.current = &c
		} else {
			m.current = nil
		}
		m.mu.Unlock()
	}
}

func (m *Module) nameOf(ctx context.Context, appID int) string {
	if appID == 0 {
		return ""
	}
	if n := m.gameName(appID); n != "" {
		return n
	}
	if n, ok := m.store.Names(ctx)[appID]; ok {
		return n
	}
	return i18n.T("Jeu " + strconv.Itoa(appID))
}

// gameFromProcesses cherche un processus lancé depuis le dossier d'un jeu installé.
// Sert hors Windows, et pour les jeux lancés sans passer par Steam.
func gameFromProcesses(ctx context.Context, lib []Game) int {
	dirs := map[string]int{}
	for _, g := range lib {
		if g.installDir != "" {
			dirs[strings.ToLower(filepath.Clean(g.installDir))+string(filepath.Separator)] = g.AppID
		}
	}
	if len(dirs) == 0 {
		return 0
	}
	procs, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return 0
	}
	for _, p := range procs {
		exe, err := p.ExeWithContext(ctx)
		if err != nil || exe == "" {
			continue
		}
		if id := matchGameDir(exe, dirs); id != 0 {
			return id
		}
	}
	return 0
}

func installDirOf(lib []Game, appID int) string {
	for _, g := range lib {
		if g.AppID == appID {
			return g.installDir
		}
	}
	return ""
}

// gamePIDs : processus lancés depuis le dossier du jeu (le jeu, son anti-triche…).
func gamePIDs(ctx context.Context, dir string) []int32 {
	if dir == "" {
		return nil
	}
	dirs := map[string]int{strings.ToLower(filepath.Clean(dir)) + string(filepath.Separator): 1}
	procs, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return nil
	}
	var out []int32
	for _, p := range procs {
		if exe, err := p.ExeWithContext(ctx); err == nil && matchGameDir(exe, dirs) != 0 {
			out = append(out, p.Pid)
		}
	}
	return out
}

func matchGameDir(exe string, dirs map[string]int) int {
	e := strings.ToLower(filepath.Clean(exe))
	for d, id := range dirs {
		if strings.HasPrefix(e, d) {
			return id
		}
	}
	return 0
}

// ── Base ──

const sessionsSchema = `
CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY, app_id INTEGER NOT NULL, name TEXT NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL,
	cpu_avg REAL NOT NULL, cpu_max REAL NOT NULL, ram_max REAL NOT NULL, gpu_avg REAL, gpu_max REAL, gpu_temp_max REAL, fps_avg REAL, fps_low REAL
);
CREATE INDEX IF NOT EXISTS sessions_start ON sessions(start);
`

func (s *Store) SaveSession(ctx context.Context, x Session) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO sessions (id, app_id, name, start, end, cpu_avg, cpu_max, ram_max, gpu_avg, gpu_max, gpu_temp_max, fps_avg, fps_low)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET end = excluded.end, cpu_avg = excluded.cpu_avg, cpu_max = excluded.cpu_max, ram_max = excluded.ram_max,
		gpu_avg = excluded.gpu_avg, gpu_max = excluded.gpu_max, gpu_temp_max = excluded.gpu_temp_max,
		fps_avg = excluded.fps_avg, fps_low = excluded.fps_low`,
		x.ID, x.AppID, x.Name, x.Start.Unix(), x.End.Unix(), x.CPUAvg, x.CPUMax, x.RAMMax, x.GPUAvg, x.GPUMax, x.GPUTempMax, x.FPSAvg, x.FPSLow)
	return err
}

func (s *Store) DeleteSession(ctx context.Context, id string) {
	_, _ = s.db.ExecContext(ctx, `DELETE FROM sessions WHERE id = ?`, id)
}

// Sessions renvoie les parties commencées depuis since, les plus récentes d'abord.
func (s *Store) Sessions(ctx context.Context, since time.Time, limit int) ([]Session, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, app_id, name, start, end, cpu_avg, cpu_max, ram_max, gpu_avg, gpu_max, gpu_temp_max, fps_avg, fps_low
		FROM sessions WHERE start >= ? ORDER BY start DESC LIMIT ?`, since.Unix(), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Session{}
	for rows.Next() {
		var x Session
		var start, end int64
		var ga, gm, gt, fa, fl sql.NullFloat64
		if err := rows.Scan(&x.ID, &x.AppID, &x.Name, &start, &end, &x.CPUAvg, &x.CPUMax, &x.RAMMax, &ga, &gm, &gt, &fa, &fl); err != nil {
			return nil, err
		}
		x.Start, x.End = time.Unix(start, 0).UTC(), time.Unix(end, 0).UTC()
		x.Minutes = int(x.End.Sub(x.Start) / time.Minute)
		x.GPUAvg, x.GPUMax, x.GPUTempMax = nullPtr(ga), nullPtr(gm), nullPtr(gt)
		x.FPSAvg, x.FPSLow = nullPtr(fa), nullPtr(fl)
		out = append(out, x)
	}
	return out, rows.Err()
}

func nullPtr(v sql.NullFloat64) *float64 {
	if !v.Valid {
		return nil
	}
	return &v.Float64
}

// WeekStart : lundi 0 h, à l'heure locale.
func WeekStart(now time.Time) time.Time {
	d := (int(now.Weekday()) + 6) % 7 // lundi = 0
	y, mo, day := now.Date()
	return time.Date(y, mo, day-d, 0, 0, 0, 0, now.Location())
}

// mergeCurrent ajoute la partie en cours en tête de liste (elle peut déjà y être, gardée au fil de l'eau).
func mergeCurrent(list []Session, cur *Session) []Session {
	if cur == nil {
		return list
	}
	out := []Session{*cur}
	for _, s := range list {
		if s.ID != cur.ID {
			out = append(out, s)
		}
	}
	return out
}

// SessionStats : temps de jeu de la semaine, d'après les sessions détectées.
type SessionStats struct {
	WeekMinutes  int    `json:"weekMinutes"`
	WeekSessions int    `json:"weekSessions"`
	TopGame      string `json:"topGame"`     // jeu le plus joué de la semaine
	DaysMinutes  [7]int `json:"daysMinutes"` // lundi → dimanche
}

func ComputeSessionStats(list []Session, now time.Time) SessionStats {
	var st SessionStats
	ws := WeekStart(now)
	per := map[string]int{}
	for _, s := range list {
		start := s.Start.In(now.Location())
		if start.Before(ws) {
			continue
		}
		st.WeekMinutes += s.Minutes
		st.WeekSessions++
		per[s.Name] += s.Minutes
		for d := 6; d >= 0; d-- { // AddDate plutôt que 24 h : juste aussi aux changements d'heure
			if !start.Before(ws.AddDate(0, 0, d)) {
				st.DaysMinutes[d] += s.Minutes
				break
			}
		}
	}
	best := 0
	for n, v := range per {
		if v > best || (v == best && n < st.TopGame) {
			best, st.TopGame = v, n
		}
	}
	return st
}

// CurrentSession : la partie en cours, ou nil (pour le Mode Live).
func (m *Module) CurrentSession() *Session {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.current == nil {
		return nil
	}
	c := *m.current
	return &c
}

// CurrentExes : noms des programmes du jeu en cours, à ne jamais proposer de fermer.
func (m *Module) CurrentExes(ctx context.Context) []string {
	c := m.CurrentSession()
	if c == nil {
		return nil
	}
	m.mu.Lock()
	dir := installDirOf(m.library, c.AppID)
	m.mu.Unlock()
	var out []string
	for _, pid := range gamePIDs(ctx, dir) {
		if p, err := process.NewProcessWithContext(ctx, pid); err == nil {
			if n, err := p.NameWithContext(ctx); err == nil {
				out = append(out, n)
			}
		}
	}
	return out
}
