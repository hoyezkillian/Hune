package toolbox

import (
	"bufio"
	"context"
	"errors"
	"io"
	"mime"
	"os/exec"
	"strings"
	"sync"
)

func contentDisposition(name string) string {
	return mime.FormatMediaType("attachment", map[string]string{"filename": name})
}

// run lance un outil dans dir, sans fenêtre et en priorité basse (un jeu ou un live passe avant),
// et donne chaque ligne de sa sortie à line. En cas d'échec, l'erreur est la dernière ligne utile.
func run(ctx context.Context, dir, exe string, args []string, line func(string)) error {
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Dir = dir
	quiet(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var errs tail
	cmd.Stderr = &errs
	if err := cmd.Start(); err != nil {
		return err
	}
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		line(sc.Text())
	}
	_, _ = io.Copy(io.Discard, stdout)
	if err := cmd.Wait(); err != nil {
		if msg := errs.last(); msg != "" {
			return errors.New(msg)
		}
		return err
	}
	return nil
}

// tail garde la fin de la sortie d'erreur (4 Ko).
type tail struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tail) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > 4096 {
		t.buf = t.buf[len(t.buf)-4096:]
	}
	return len(p), nil
}

func (t *tail) last() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	lines := strings.Split(strings.TrimSpace(string(t.buf)), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}
