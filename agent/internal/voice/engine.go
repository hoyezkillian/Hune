package voice

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

const (
	maxSamples  = 40 * rate
	loadTimeout = 40 * time.Second // un vieux disque lit les 670 Mo lentement, la première fois
	writeLimit  = 20 * time.Second
	restAfter   = 2 * time.Minute // sans parler depuis ce temps : rendre la mémoire (900 Mo)
)

// request, reply : ce que se disent Hune et le programme qui écrit (sherpa.go).
type request struct {
	Hot     string `json:"hot"` // mots attendus, séparés par « / »
	Samples int    `json:"samples"`
}
type reply struct {
	Text  string `json:"text"`
	Error string `json:"error,omitempty"`
}

// engine garde le programme prêt entre deux phrases : le charger prend une à deux secondes, écrire
// une phrase ensuite, deux dixièmes.
type engine struct {
	dir     func() string
	command func() (*exec.Cmd, error)

	mu   sync.Mutex // une demande à la fois
	cmd  *exec.Cmd
	in   io.WriteCloser
	out  chan reply // fermé : le programme s'est arrêté
	rest *time.Timer
}

func newEngine(dir func() string) *engine {
	return &engine{dir: dir, command: func() (*exec.Cmd, error) {
		exe, err := os.Executable()
		if err != nil {
			return nil, err
		}
		return exec.Command(exe, "-ear"), nil
	}}
}

// warm charge le programme dès que le micro s'allume : il est prêt avant la fin de la phrase.
func (e *engine) warm() {
	e.mu.Lock()
	defer e.mu.Unlock()
	if err := e.startLocked(); err != nil {
		log.Printf("voix : %v", err)
	}
}

func (e *engine) startLocked() error {
	if e.cmd != nil {
		e.rest.Reset(restAfter)
		return nil
	}
	cmd, err := e.command()
	if err != nil {
		return err
	}
	quiet(cmd)
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	complaint := &tail{}
	cmd.Stderr = complaint
	if err := cmd.Start(); err != nil {
		return err
	}
	out := make(chan reply, 1)
	go func() {
		defer close(out)
		r := bufio.NewReaderSize(stdout, 1<<16)
		for {
			line, err := r.ReadBytes('\n')
			if err != nil {
				break
			}
			var a reply
			if json.Unmarshal(line, &a) == nil {
				out <- a
			}
		}
		_ = cmd.Wait()
	}()
	e.cmd, e.in, e.out = cmd, in, out
	if _, err := io.WriteString(in, e.dir()+"\n"); err != nil {
		e.stopLocked()
		return err
	}
	a, err := e.replyLocked(loadTimeout)
	if err == nil && a.Error != "" {
		err = errors.New(a.Error)
	}
	if err != nil {
		e.stopLocked()
		return errors.New(strings.TrimSpace(err.Error() + " " + complaint.String()))
	}
	e.rest = time.AfterFunc(restAfter, e.stop)
	return nil
}

func (e *engine) replyLocked(limit time.Duration) (reply, error) {
	t := time.NewTimer(limit)
	defer t.Stop()
	select {
	case a, ok := <-e.out:
		if !ok {
			return a, errors.New("le programme s'est arrêté")
		}
		return a, nil
	case <-t.C:
		return reply{}, errors.New("pas de réponse")
	}
}

// write écrit ce qui est dit. Si le programme s'est arrêté entre-temps, il est relancé une fois.
func (e *engine) write(samples []int16, hot string) (string, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if len(samples) > maxSamples {
		samples = samples[len(samples)-maxSamples:]
	}
	var err error
	for range 2 {
		if err = e.startLocked(); err != nil {
			break
		}
		head, _ := json.Marshal(request{Hot: hot, Samples: len(samples)})
		b := bytes.NewBuffer(append(head, '\n'))
		_ = binary.Write(b, binary.LittleEndian, samples)
		if _, err = e.in.Write(b.Bytes()); err == nil {
			var a reply
			if a, err = e.replyLocked(writeLimit); err == nil {
				e.rest.Reset(restAfter)
				return a.Text, nil
			}
		}
		e.stopLocked()
	}
	log.Printf("voix : %v", err)
	return "", errors.New("Hune n’a pas réussi à écrire ta phrase. Réessaie.")
}

func (e *engine) stop() {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.stopLocked()
}

func (e *engine) stopLocked() {
	if e.cmd == nil {
		return
	}
	if e.rest != nil {
		e.rest.Stop()
	}
	_ = e.in.Close()
	_ = e.cmd.Process.Kill()
	for range e.out { // jusqu'à l'arrêt complet
	}
	e.cmd = nil
}

// tail garde la fin de ce que le programme écrit en cas de souci.
type tail struct {
	mu sync.Mutex
	b  []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.b = append(t.b, p...)
	t.b = t.b[max(0, len(t.b)-500):]
	return len(p), nil
}

func (t *tail) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.b)
}
