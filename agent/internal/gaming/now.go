package gaming

// Les performances du moment, pour le panneau posé par-dessus le jeu. Les sessions (sessions.go)
// font des moyennes toutes les 20 s ; ici, il faut un chiffre qui bouge.

import (
	"context"
	"sync"
	"time"
)

// Now : un champ nil est inconnu.
type Now struct {
	GPU, GPUTemp, FPS *float64
	Game              string
	NeedsAdmin        bool // les FPS demandent le mode administrateur
}

const gpuEvery = 2 * time.Second // nvidia-smi est un programme à lancer : pas plus souvent

type gpuNow struct {
	mu         sync.Mutex
	reader     gpuReader
	at         time.Time
	load, temp *float64
}

func (g *gpuNow) read(ctx context.Context) (load, temp *float64) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if time.Since(g.at) > gpuEvery {
		g.load, g.temp = nil, nil
		if l, t, ok := g.reader.read(ctx); ok {
			g.load, g.temp = &l, &t
		}
		g.at = time.Now()
	}
	return g.load, g.temp
}

func (m *Module) Now(ctx context.Context) Now {
	var n Now
	n.GPU, n.GPUTemp = m.gpuNow.read(ctx)
	if s := m.CurrentSession(); s != nil {
		n.Game = s.Name
		if v, ok := m.fps.now(time.Now()); ok {
			n.FPS = &v
		}
		n.NeedsAdmin = m.fps.Status().State == fpsNeedsAdmin
	}
	return n
}

// second compte les images de la seconde en cours et garde le résultat de la précédente.
type second struct {
	start time.Time
	cur   frameWindow
	fps   float64
	at    time.Time // fin de la dernière seconde complète
}

func (s *second) add(now time.Time, ms float64) {
	switch d := now.Sub(s.start); {
	case d >= 3*time.Second: // première image, ou jeu resté en pause
		s.start, s.cur = now, frameWindow{}
	case d >= time.Second:
		s.fps, s.at = s.cur.fps(), now
		s.start, s.cur = now, frameWindow{}
	}
	s.cur.add(ms)
}

// now : les FPS de la dernière seconde, si elle est récente.
func (f *fpsMonitor) now(t time.Time) (float64, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.last.fps <= 0 || t.Sub(f.last.at) > 3*time.Second {
		return 0, false
	}
	return round1(f.last.fps), true
}
