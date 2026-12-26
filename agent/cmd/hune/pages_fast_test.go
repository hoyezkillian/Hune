package main

import (
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

// Un vrai Hune, ouvert sans Ollama ni OBS : chaque page doit avoir sa réponse en moins d'une seconde,
// au premier passage comme plus tard. À lancer avec HUNE_SYSTEM_TESTS=1 (CI Windows).
func TestRealPagesAnswerFast(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS=1 pour l'essayer")
	}
	dir := t.TempDir()
	exe := filepath.Join(dir, "hune")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	if out, err := exec.Command("go", "build", "-o", exe, ".").CombinedOutput(); err != nil {
		t.Fatalf("%v : %s", err, out)
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := l.Addr().String()
	l.Close()
	data, err := os.MkdirTemp("", "hune-pages")
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(exe)
	cmd.Env = append(os.Environ(), "HUNE_ADDR="+addr, "HUNE_TOKEN=essai", "HUNE_NO_BROWSER=1", "HUNE_DATA_DIR="+data)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		_ = os.RemoveAll(data)
	})
	get := func(path string) (int, time.Duration) {
		req, _ := http.NewRequest("GET", "http://"+addr+path, nil)
		req.Header.Set("Authorization", "Bearer essai")
		start := time.Now()
		res, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
		if err != nil {
			return 0, time.Since(start)
		}
		defer res.Body.Close()
		_, _ = io.Copy(io.Discard, res.Body)
		return res.StatusCode, time.Since(start)
	}
	for end := time.Now().Add(30 * time.Second); ; time.Sleep(100 * time.Millisecond) {
		if code, _ := get("/api/health"); code == 200 {
			break
		}
		if time.Now().After(end) {
			t.Fatal("Hune ne répond pas")
		}
	}
	// Pour mémoire : ce que coûte un programme fermé (Ollama, OBS), que les pages ne doivent pas attendre.
	start := time.Now()
	if c, err := net.DialTimeout("tcp", "localhost:11434", 5*time.Second); err == nil {
		c.Close()
	}
	t.Logf("porte fermée sur ce PC : réponse en %v", time.Since(start).Round(time.Millisecond))
	pages := []string{"/api/gaming", "/api/machines", "/api/metrics", "/api/hardware", "/api/security", "/api/history?days=7",
		"/api/home", "/api/care", "/api/tidy", "/api/modes", "/api/toolbox", "/api/twitch", "/api/live", "/api/live/obs",
		"/api/shortcuts", "/api/editor", "/api/editor/publish", "/api/clips", "/api/brief", "/api/savings", "/api/actions",
		"/api/server", "/api/reminders", "/api/panel", "/api/voice/settings", "/api/transfer", "/api/autostart", "/api/gaming/deals"}
	// Trois passages : à l'ouverture, juste après, puis quand les réponses gardées ont vieilli.
	for round, pause := range []time.Duration{0, time.Second, 16 * time.Second} {
		time.Sleep(pause)
		for _, p := range pages {
			code, d := get(p)
			if d > 100*time.Millisecond || code != 200 {
				t.Logf("passage %d, %s : %d en %v", round+1, p, code, d.Round(time.Millisecond))
			}
			if d > time.Second {
				t.Errorf("passage %d, %s : %v, plus d'une seconde", round+1, p, d.Round(time.Millisecond))
			}
		}
	}
}
