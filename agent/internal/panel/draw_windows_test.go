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
func panelFor(t *testing.T, hash string, page ...string) (m *Module, seen chan string) {
	t.Helper()
	seen = make(chan string, 100)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/seen" {
			q, _ := url.QueryUnescape(r.URL.RawQuery)
			seen <- q
			return
		}
		w.Header().Set("Content-Type", "text/html")
		html := measurePage
		if len(page) > 0 {
			html = page[0]
		}
		_, _ = w.Write([]byte(html))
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
		for _, p := range []*pane{&m.pane, &m.side} {
			if p.proc != nil {
				p.proc.Stop()
			}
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

// La page d'essai : on tire ses coins, on la glisse ailleurs ; une hauteur choisie, elle la remplit.
const pullPage = `<!doctype html><title>x</title><body style="margin:0;background:#2a6"><script>
const say = (m) => window.chrome.webview.postMessage(m)
addEventListener('hune-panel', (e) => {
  if (e.detail.state === 'closed') return
  say(e.detail.sized ? 'fill' : 'size:300')
  requestAnimationFrame(() => requestAnimationFrame(() => say('drawn:' + e.detail.state)))
})
addEventListener('pointerdown', (e) => say(e.clientX < 20 && e.clientY > innerHeight - 20 ? 'edge:sw' : 'drag'))
say('ready')
</script>`

func mouse(x, y int32) { user32.NewProc("SetCursorPos").Call(uintptr(x), uintptr(y)) }
func button(flag uintptr) {
	user32.NewProc("mouse_event").Call(flag, 0, 0, 0, 0)
	time.Sleep(300 * time.Millisecond)
}

// pull appuie en (x, y), va jusqu'à (x+dx, y+dy) par petits pas, et relâche.
func pull(x, y, dx, dy int32) {
	mouse(x, y)
	time.Sleep(200 * time.Millisecond)
	button(2)
	for i := int32(1); i <= 20; i++ {
		mouse(x+dx*i/20, y+dy*i/20)
		user32.NewProc("mouse_event").Call(1, 0, 0, 0, 0)
		time.Sleep(20 * time.Millisecond)
	}
	time.Sleep(200 * time.Millisecond)
	button(4)
}

func rectOf(h windows.HWND) (r area) {
	procGetWindowRect.Call(uintptr(h), uintptr(unsafe.Pointer(&r)))
	return r
}

// À la souris, sur un vrai Windows : agrandir la vignette par un coin, la glisser, la retrouver en
// jeu à la même place ; puis séparer le chat, qui a sa propre fenêtre.
func TestArrange(t *testing.T) {
	m, _ := panelFor(t, "", pullPage)
	if err := m.Arrange(); err != nil {
		t.Fatal(err)
	}
	state := func(want string) func() bool { return func() bool { return m.Overview().State == want } }
	until(t, "arrange", 20*time.Second, state(stateArrange))
	time.Sleep(300 * time.Millisecond)
	h := panelWindow()
	before := rectOf(h)
	if w, ht := before.Right-before.Left, before.Bottom-before.Top; w != width || ht != 300 {
		t.Fatalf("taille au départ : %d × %d", w, ht)
	}
	pull(before.Left+6, before.Bottom-6, -100, 80)
	time.Sleep(300 * time.Millisecond)
	big := rectOf(h)
	near := func(got, want int32) bool { return got-want < 8 && want-got < 8 }
	if !near(big.Right-big.Left, width+100) || !near(big.Bottom-big.Top, 380) || !near(big.Right, before.Right) || !near(big.Top, before.Top) || !drawn() {
		t.Fatalf("agrandie : %+v puis %+v, dessinée %v, %+v", before, big, drawn(), m.Overview().Settings)
	}
	pull(big.Left+100, big.Top+100, -200, 60)
	time.Sleep(300 * time.Millisecond)
	moved := rectOf(h)
	if !near(moved.Left, big.Left-200) || !near(moved.Top, big.Top+60) || !near(moved.Right-moved.Left, big.Right-big.Left) {
		t.Fatalf("glissée : %+v puis %+v", big, moved)
	}
	if _, err := m.send("keep"); err != nil {
		t.Fatal(err)
	}
	until(t, "kept", 5*time.Second, state(stateKept))
	time.Sleep(300 * time.Millisecond)
	if r := rectOf(h); !near(r.Left, moved.Left) || !near(r.Bottom, moved.Bottom) {
		t.Fatalf("en jeu : %+v, attendu %+v", r, moved)
	}
	if s := New(m.path, "", "", nil).s; !near(int32(s.KeptW), width+100) || !near(int32(s.KeptH), 380) || s.OpenW != width || s.OpenH != 0 {
		t.Fatalf("retenue : %+v", s)
	}

	alpha := func() (a byte) {
		var flags uint32
		user32.NewProc("GetLayeredWindowAttributes").Call(uintptr(h), 0, uintptr(unsafe.Pointer(&a)), uintptr(unsafe.Pointer(&flags)))
		return a
	}
	half, yes, split := 50, true, "split"
	if err := m.Update(Change{Opacity: &half, Cam: &yes, Layout: &split}); err != nil {
		t.Fatal(err)
	}
	until(t, "opacité", 3*time.Second, func() bool { return alpha() == 127 })
	chat := func() windows.HWND {
		name, _ := windows.UTF16PtrFromString("HunePanelChat")
		w, _, _ := user32.NewProc("FindWindowW").Call(uintptr(unsafe.Pointer(name)), 0)
		return windows.HWND(w)
	}
	until(t, "chat à part", 20*time.Second, func() bool { m.mu.Lock(); defer m.mu.Unlock(); return m.side.state == stateKept })
	if !windows.IsWindowVisible(chat()) || !windows.IsWindowVisible(h) {
		t.Fatal("les deux vignettes doivent se voir")
	}
	if err := m.Update(Change{Reset: true}); err != nil {
		t.Fatal(err)
	}
	until(t, "taille d’origine", 5*time.Second, func() bool { r := rectOf(h); return r.Right-r.Left == width && r.Bottom-r.Top == 300 })
	if _, err := m.send("close"); err != nil {
		t.Fatal(err)
	}
	until(t, "tout fermer", 5*time.Second, func() bool { return !windows.IsWindowVisible(chat()) && !windows.IsWindowVisible(h) })
}
