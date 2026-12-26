package voice

import (
	"sync"
	"time"
)

// micWait : le temps laissé à Windows pour donner la liste des micros. La première fois, il réveille
// tout son service audio (près de 2 s) : la page s'ouvre alors avec la dernière liste connue, et la
// vraie arrive à la lecture suivante, 3 s après.
const micWait = 200 * time.Millisecond

type micList struct {
	list func() []string

	mu    sync.Mutex
	last  []string
	doing chan struct{} // fermé quand la lecture en cours est finie
}

// Last relit les micros, sans jamais faire attendre la page plus de micWait.
func (l *micList) Last() []string {
	l.mu.Lock()
	done := l.doing
	if done == nil {
		done = make(chan struct{})
		l.doing = done
		go func() {
			names := l.list()
			l.mu.Lock()
			l.last, l.doing = names, nil
			l.mu.Unlock()
			close(done)
		}()
	}
	l.mu.Unlock()
	t := time.NewTimer(micWait)
	defer t.Stop()
	select {
	case <-done:
	case <-t.C:
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.last
}

var mics = micList{list: listMics}
