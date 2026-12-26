package launcher

import (
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strconv"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// Avec un vrai Edge : la fenêtre déjà ouverte, réduite, revient devant ; aucune autre ne s'ouvre.
func TestShowOpen(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS=1 pour ouvrir une vraie fenêtre")
	}
	if ShowOpen() {
		t.Fatal("aucun Hune n’est ouvert")
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<!doctype html><title>Gaming · Hune</title>essai"))
	}))
	defer srv.Close()
	dir, err := os.MkdirTemp("", "hune-show") // Edge garde ses fichiers un instant : pas de t.TempDir()
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(dir)
	cmd := exec.Command(findBrowser("edge"), appArgs(srv.URL, 600, 400, dir)...)
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = exec.Command("taskkill", "/F", "/T", "/PID", strconv.Itoa(cmd.Process.Pid)).Run() }()

	var h uintptr
	for end := time.Now().Add(30 * time.Second); h == 0; time.Sleep(200 * time.Millisecond) {
		for w := range huneWindows() {
			h = w
		}
		if time.Now().After(end) {
			t.Fatal("la fenêtre d’essai ne s’ouvre pas")
		}
	}
	time.Sleep(time.Second)
	procShowWindow.Call(h, 6) // SW_MINIMIZE
	time.Sleep(500 * time.Millisecond)
	if !ShowOpen() {
		t.Fatal("fenêtre pas retrouvée")
	}
	time.Sleep(500 * time.Millisecond)
	if min, _, _ := procIsIconic.Call(h); min != 0 || windows.GetForegroundWindow() != windows.HWND(h) {
		t.Fatalf("réduite : %v, devant : %v, attendu %v", min != 0, windows.GetForegroundWindow(), h)
	}
	if n := len(huneWindows()); n != 1 {
		t.Fatalf("%d fenêtres", n)
	}
}
