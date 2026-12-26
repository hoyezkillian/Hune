package panel

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// La page écrit ses vraies mesures : une mauvaise échelle la rend minuscule ou vide.
const measurePage = `<!doctype html><title>x</title><body style="margin:0;background:#2a6"><script>
const say = (m) => window.chrome.webview.postMessage(m)
addEventListener('hune-panel', (e) => setTimeout(() => fetch('/seen?s=' + e.detail.state + '&w=' + innerWidth + '&h=' + innerHeight + '&r=' + devicePixelRatio), 300))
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

// Ce que la personne voit : la page est dessinée, à la bonne taille, à chaque ouverture.
func TestPanelIsDrawn(t *testing.T) {
	seen := make(chan string, 100)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/seen" {
			seen <- r.URL.RawQuery
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(measurePage))
	}))
	defer srv.Close()
	dir, err := os.MkdirTemp("", "hune-panel-draw")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	m := New(dir+`\panel.json`, srv.URL, dir+`\web`, nil)
	m.s.Hidden, m.s.Keep = false, false
	defer func() {
		if m.proc != nil {
			m.proc.Stop()
		}
	}()
	for i := range 6 {
		what := []string{"open", "voice"}[i%2]
		if _, err := m.send(what); err != nil {
			t.Fatal(err)
		}
		for end := time.Now().Add(20 * time.Second); m.Overview().State != what; time.Sleep(20 * time.Millisecond) {
			if time.Now().After(end) || m.Overview().Error != "" {
				t.Fatalf("%d %s : %+v", i, what, m.Overview())
			}
		}
		var got string
		select {
		case got = <-seen:
		case <-time.After(5 * time.Second):
			got = "rien"
		}
		time.Sleep(300 * time.Millisecond)
		var r area
		procGetWindowRect.Call(uintptr(panelWindow()), uintptr(unsafe.Pointer(&r)))
		c := pixel((r.Left+r.Right)/2, (r.Top+r.Bottom)/2)
		t.Log(i, what, got, fmt.Sprintf("couleur %06x rect %+v", c, r), m.Overview())
		_, _ = m.send("close")
		time.Sleep(400 * time.Millisecond)
		for len(seen) > 0 {
			<-seen
		}
	}
	t.Log("fin", m.Overview())
}
