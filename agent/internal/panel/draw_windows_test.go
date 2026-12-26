package panel

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// La page écrit ses vraies mesures : une mauvaise échelle la rend minuscule ou vide. Avec #mute,
// elle ne dit jamais qu'elle a dessiné quelque chose.
const measurePage = `<!doctype html><title>x</title><body style="margin:0;background:#2a6"><script>
const say = (m) => window.chrome.webview.postMessage(m)
addEventListener('hune-panel', (e) => {
  if (e.detail.state === 'closed') return
  if (location.hash !== '#mute') requestAnimationFrame(() => requestAnimationFrame(() => say('drawn:' + e.detail.state)))
  setTimeout(() => fetch('/seen?' + innerWidth + ' ' + Math.round(innerWidth * devicePixelRatio)), 300)
})
say('size:300'); say('ready')
</script>`

func pixel(x, y int32) uint32 {
	dc, _, _ := user32.NewProc("GetDC").Call(0)
	defer user32.NewProc("ReleaseDC").Call(0, dc)
	c, _, _ := gdi32.NewProc("GetPixel").Call(dc, uintptr(x), uintptr(y))
	return uint32(c)
}

func panelWindow() windows.HWND {
	name, _ := windows.UTF16PtrFromString("HunePanel")
	h, _, _ := user32.NewProc("FindWindowW").Call(uintptr(unsafe.Pointer(name)), 0)
	return windows.HWND(h)
}

// panelFor prépare un panneau relié à la page d'essai, visible dans les captures.
func panelFor(t *testing.T, hash string) (m *Module, seen chan string) {
	t.Helper()
	seen = make(chan string, 100)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/seen" {
			q, _ := url.QueryUnescape(r.URL.RawQuery)
			seen <- q
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(measurePage))
	}))
	dir, err := os.MkdirTemp("", "hune-panel-draw") // WebView2 garde ses fichiers un instant : pas de t.TempDir()
	if err != nil {
		t.Fatal(err)
	}
	m = New(dir+`\panel.json`, srv.URL+"/"+hash, dir+`\web`, nil)
	m.s.Hidden, m.s.Keep = false, false
	t.Cleanup(func() {
		m.mu.Lock()
		m.stopped = true
		if m.proc != nil {
			m.proc.Stop()
		}
		m.mu.Unlock()
		for range 60 {
			if panelWindow() == 0 {
				break
			}
			time.Sleep(50 * time.Millisecond)
		}
		srv.Close()
		if b, err := os.ReadFile(dir + `\panel.log`); err == nil {
			t.Logf("panel.log :\n%s", b)
		}
		_ = os.RemoveAll(dir)
	})
	return m, seen
}

func until(t *testing.T, what string, limit time.Duration, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(limit); !ok(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatalf("trop long : %s", what)
		}
	}
}

// drawn : la page d'essai, verte, est bien ce qu'on voit au milieu et près des bords de la fenêtre.
func drawn() bool {
	h := panelWindow()
	if h == 0 {
		return false
	}
	var r area
	procGetWindowRect.Call(uintptr(h), uintptr(unsafe.Pointer(&r)))
	for _, p := range [][2]int32{{(r.Left + r.Right) / 2, (r.Top + r.Bottom) / 2}, {r.Left + 30, r.Top + 30}, {r.Right - 30, r.Bottom - 30}} {
		c := pixel(p[0], p[1])
		if red, green, blue := c&0xff, c>>8&0xff, c>>16&0xff; green < red+60 || green < blue+40 {
			return false
		}
	}
	return true
}

// Ce que la personne voit : la page est dessinée, à la bonne taille, à chaque ouverture.
func TestPanelIsDrawn(t *testing.T) {
	m, seen := panelFor(t, "")
	for i := range 8 {
		what := []string{"open", "voice"}[i%2]
		if what == "voice" {
			start := time.Now()
			if err := m.ShowVoice(); err != nil {
				t.Fatal(err, m.Overview())
			}
			t.Logf("phrase au micro affichée en %v", time.Since(start))
		} else if _, err := m.send(what); err != nil {
			t.Fatal(err)
		}
		until(t, what, 20*time.Second, func() bool { return m.Overview().State == what })
		until(t, "dessin", 2*time.Second, drawn)
		var r area
		procGetWindowRect.Call(uintptr(panelWindow()), uintptr(unsafe.Pointer(&r)))
		if got, want := <-seen, fmt.Sprintf("%d %d", width, r.Right-r.Left); got != want {
			t.Fatalf("largeur de la page, puis en vrais pixels : %s, attendu %s", got, want)
		}
		if _, err := m.send("close"); err != nil {
			t.Fatal(err)
		}
		until(t, "fermeture", 3*time.Second, func() bool { return !windows.IsWindowVisible(panelWindow()) })
	}
}

// Une page qui ne dessine rien : jamais de carré noir, et une vraie erreur.
func TestSilentPageStaysInvisible(t *testing.T) {
	m, _ := panelFor(t, "#mute")
	seen := false
	stop, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			case <-time.After(20 * time.Millisecond):
				seen = seen || drawn()
			}
		}
	}()
	err := m.ShowVoice()
	close(stop)
	<-done
	if err == nil || seen {
		t.Fatalf("erreur %v, vu à l’écran : %v", err, seen)
	}
}

// Les programmes de WebView2 s'arrêtent parfois, surtout celui de la carte graphique quand un jeu
// démarre. Le panneau reste, revient, ou Hune en ouvre un neuf : jamais une vignette qui disparaît.
func TestPanelSurvivesCrashes(t *testing.T) {
	m, _ := panelFor(t, "")
	// Arrête les programmes de WebView2 dont la commande contient what ("" : le principal).
	kill := func(what string) {
		t.Helper()
		m.mu.Lock()
		pid := m.proc.(*window).cmd.Process.Pid
		m.mu.Unlock()
		script := fmt.Sprintf(`$b = Get-CimInstance Win32_Process -Filter "ParentProcessId=%d AND Name='msedgewebview2.exe'"
$t = if ('%s') { Get-CimInstance Win32_Process -Filter "ParentProcessId=$($b.ProcessId)" | ? { $_.CommandLine -like '*%s*' } } else { $b }
$t | %% { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`, pid, what, what)
		out, err := exec.Command("powershell", "-NoProfile", "-Command", script).CombinedOutput()
		t.Logf("arrêté %q : %s", what, strings.TrimSpace(string(out)))
		if err != nil || strings.TrimSpace(string(out)) == "" {
			t.Fatalf("rien arrêté : %v", err)
		}
	}
	if _, err := m.send("open"); err != nil {
		t.Fatal(err)
	}
	until(t, "ouverture", 20*time.Second, func() bool { return m.Overview().State == stateOpen && drawn() })
	for _, what := range []string{"--type=gpu-process", "--type=renderer", ""} {
		kill(what)
		time.Sleep(500 * time.Millisecond)
		// Le clavier peut être parti ailleurs : la touche doit suffire à la revoir.
		if _, err := m.send("open"); err != nil {
			t.Fatal(err)
		}
		until(t, "retour après "+what, 20*time.Second, func() bool { return m.Overview().State == stateOpen && drawn() })
		if ov := m.Overview(); ov.Error != "" {
			t.Fatalf("%+v", ov)
		}
	}
}
