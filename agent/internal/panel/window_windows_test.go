package panel

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Ce programme de test joue aussi le rôle de Hune.exe -panel.
func TestMain(m *testing.M) {
	if len(os.Args) > 1 && os.Args[1] == "-panel" {
		os.Exit(RunWindow())
	}
	os.Exit(m.Run())
}

const testPage = `<!doctype html><title>x</title><body style="margin:0;background:#2a6"><script>
const say = (m) => window.chrome.webview.postMessage(m)
let n = 0
const seen = (s) => fetch('/seen?s=' + s + '&v=' + document.visibilityState)
addEventListener('hune-panel', (e) => {
  const s = e.detail.state
  if (s === 'closed') seen(s)
  else requestAnimationFrame(() => { say('drawn:' + s); seen(s) }) // une page cachée ne passe jamais ici
})
addEventListener('keydown', (e) => { if (e.key === 'Escape') say('close') })
say('size:300'); say('ready')
</script>`

// Sur un vrai Windows, avec un vrai WebView2 : ouvrir, rester discret, refermer.
func TestRealPanel(t *testing.T) {
	seen := make(chan string, 20)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/seen" {
			seen <- r.URL.Query().Get("s") + " " + r.URL.Query().Get("v")
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(testPage))
	}))
	defer srv.Close()

	// WebView2 garde ses fichiers un instant après sa fermeture : pas de t.TempDir().
	dir, err := os.MkdirTemp("", "hune-panel")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)

	m := New(dir+`\panel.json`, srv.URL, dir+`\web`, nil)
	defer func() {
		if m.proc != nil {
			m.proc.Stop()
		}
	}()
	wait := func(state string) {
		t.Helper()
		for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
			if ov := m.Overview(); ov.State == state {
				return
			} else if ov.Error != "" {
				t.Fatal(ov.Error)
			}
		}
		t.Fatalf("état %q, attendu %q", m.Overview().State, state)
	}
	page := func(want string) {
		t.Helper()
		select {
		case got := <-seen:
			if got != want {
				t.Fatalf("la page a vu %q, attendu %q", got, want)
			}
		case <-time.After(10 * time.Second):
			t.Fatalf("la page n’a rien vu, attendu %q", want)
		}
	}
	find := func() windows.HWND {
		name, _ := windows.UTF16PtrFromString("HunePanel")
		h, _, _ := user32.NewProc("FindWindowW").Call(uintptr(unsafe.Pointer(name)), 0)
		return windows.HWND(h)
	}
	exStyle := func() uintptr {
		i := -20
		s, _, _ := user32.NewProc("GetWindowLongPtrW").Call(uintptr(find()), uintptr(i))
		return s
	}
	// La fenêtre la plus haute au milieu du panneau : lui, ou ce qu'il y a dessous.
	hit := func() windows.HWND {
		var r area
		procGetWindowRect.Call(uintptr(find()), uintptr(unsafe.Pointer(&r)))
		at := uint64(uint32((r.Left+r.Right)/2)) | uint64(uint32((r.Top+r.Bottom)/2))<<32
		h, _, _ := user32.NewProc("WindowFromPoint").Call(uintptr(at))
		root, _, _ := user32.NewProc("GetAncestor").Call(h, 2)
		return windows.HWND(root)
	}

	start := time.Now()
	if msg, err := m.Toggle(); err != nil || msg != "ouvert" {
		t.Fatal(msg, err)
	}
	wait(stateOpen)
	t.Logf("ouvert en %v", time.Since(start))
	page("open visible")
	h := find()
	time.Sleep(300 * time.Millisecond)
	if !windows.IsWindowVisible(h) || exStyle()&wsExTopmost == 0 || hit() != h {
		t.Fatalf("pas devant : visible %v, style %x, dessous %v", windows.IsWindowVisible(h), exStyle(), hit())
	}
	if fg := windows.GetForegroundWindow(); fg != h {
		t.Errorf("le panneau n’a pas la main : %v, attendu %v", fg, h)
	}
	var affinity uint32
	user32.NewProc("GetWindowDisplayAffinity").Call(uintptr(h), uintptr(unsafe.Pointer(&affinity)))
	if affinity != excludeFromCapture {
		t.Errorf("visible dans les captures : %x", affinity)
	}
	var r area
	procGetWindowRect.Call(uintptr(h), uintptr(unsafe.Pointer(&r)))
	if w, ht := r.Right-r.Left, r.Bottom-r.Top; w < width || w*300/width-ht > 2 || ht-w*300/width > 2 {
		t.Errorf("taille %d × %d", w, ht)
	}

	// Échap : version discrète, qui laisse passer les clics et rend la main.
	keybd := user32.NewProc("keybd_event")
	keybd.Call(0x1B, 0, 0, 0)
	keybd.Call(0x1B, 0, 2, 0)
	wait(stateKept)
	page("kept visible")
	time.Sleep(200 * time.Millisecond)
	if !windows.IsWindowVisible(h) || exStyle()&wsExTransparent == 0 || hit() == h {
		t.Fatal("la version discrète gêne les clics")
	}
	if windows.GetForegroundWindow() == h {
		t.Error("la main n’est pas rendue")
	}

	if _, err := m.Toggle(); err != nil {
		t.Fatal(err)
	}
	wait(stateOpen)
	page("open visible")
	if hit() != h {
		t.Fatal("on ne peut plus cliquer dedans")
	}
	no := false
	if err := m.Update(Change{Keep: &no}); err != nil {
		t.Fatal(err)
	}
	if msg, err := m.Toggle(); err != nil || msg != "refermé" {
		t.Fatal(msg, err)
	}
	wait(stateClosed)
	time.Sleep(100 * time.Millisecond)
	if windows.IsWindowVisible(h) {
		t.Fatal("toujours visible")
	}

	// Une phrase au micro : visible sans gêner ni prendre la main, puis refermé par la page.
	for len(seen) > 0 {
		<-seen
	}
	before := windows.GetForegroundWindow()
	if err := m.ShowVoice(); err != nil {
		t.Fatal(err)
	}
	wait(stateVoice)
	for got := ""; got != "voice visible"; { // l'annonce de la fermeture peut arriver juste avant
		select {
		case got = <-seen:
		case <-time.After(10 * time.Second):
			t.Fatal("la page n’a pas vu la phrase au micro")
		}
	}
	time.Sleep(200 * time.Millisecond)
	if !windows.IsWindowVisible(h) || hit() == h || windows.GetForegroundWindow() != before {
		t.Fatal("la phrase au micro gêne le jeu")
	}
	if _, err := m.Toggle(); err != nil { // la touche du panneau l'ouvre pour cliquer dedans
		t.Fatal(err)
	}
	wait(stateOpen)

	// Hune s'arrête : sa fenêtre aussi.
	m.proc.Stop()
	for end := time.Now().Add(5 * time.Second); find() != 0; time.Sleep(50 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("la fenêtre reste après Hune")
		}
	}
}
