package live

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestOBSTitle(t *testing.T) {
	for title, want := range map[string]bool{
		"OBS 32.0.4 - Profil : Sans nom - Scènes : Sans nom": true,
		"OBS Studio 30.2.3 - Profile: Untitled":              true,
		"OBS Studio":                                         false, // fenêtre de question au démarrage
		"Projecteur - Programme":                             false,
		"Paramètres":                                         false,
		"Tuto OBS 32 - Google Chrome":                        false,
	} {
		if obsTitle.MatchString(title) != want {
			t.Errorf("%q : attendu %v", title, want)
		}
	}
}

// Avec un vrai OBS installé et déjà configuré : HUNE_TEST_REAL_OBS=1 go test ./internal/live -run RealWindow
func TestRealWindow(t *testing.T) {
	if os.Getenv("HUNE_TEST_REAL_OBS") == "" {
		t.Skip("HUNE_TEST_REAL_OBS vide")
	}
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{})
	defer m.obs.Close()
	mux := http.NewServeMux()
	m.sceneRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	call := func(path, body string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/live/obs/"+path, strings.NewReader(body)))
		t.Logf("%s %s : %d %s", path, body, w.Code, strings.TrimSpace(w.Body.String()))
		return w.Code, w.Body.String()
	}
	must := func(path, body, window string) {
		t.Helper()
		if code, msg := call(path, body); code >= 300 {
			t.Fatal(msg)
		}
		if got := obsWindow(); got != window {
			t.Fatalf("fenêtre %q, attendu %q", got, window)
		}
	}
	launch := func(body, window string) {
		t.Helper()
		if code, msg := call("launch", body); code != 200 {
			t.Fatal(msg)
		}
		ready := func() bool { return m.obs.Request(context.Background(), "GetSceneList", nil, nil) == nil }
		seen := false // une fenêtre qui apparaît puis disparaît serait gênante en jeu
		if !waitOBS(60*time.Second, func() bool { seen = seen || obsWindow() == "shown"; return ready() }) {
			t.Fatal("OBS ne répond pas")
		}
		if got := obsWindow(); got != window || seen != (window == "shown") {
			t.Fatalf("fenêtre %q (vue : %v), attendu %q", got, seen, window)
		}
	}

	t.Cleanup(func() {
		if t.Failed() {
			t.Logf("fenêtres d’OBS : %+v", findOBS())
			out, _ := exec.Command("powershell", "-NoProfile", "-Command", "Get-Date -f HH:mm:ss.fff; Get-CimInstance Win32_Process -Filter \"Name like 'obs%'\" | Format-List Name,ProcessId,ParentProcessId,CommandLine,ThreadCount,HandleCount; Get-Process obs* | Format-List Name,Id,HasExited,Responding,CPU").CombinedOutput()
			t.Logf("%s", out)
		}
	})
	launch(`{}`, "hidden")
	must("window", `{"show":true}`, "shown")
	must("window", `{"show":true}`, "shown") // déjà visible : ne doit pas la cacher
	procShowWindow.Call(uintptr(findOBS().main), 6)
	must("window", `{"show":true}`, "shown") // réduite dans la barre des tâches
	if min, _, _ := procIsIconic.Call(uintptr(findOBS().main)); min != 0 {
		t.Fatal("toujours réduite")
	}
	must("window", `{"show":false}`, "hidden")
	if err := m.obs.Request(context.Background(), "StartRecord", nil, nil); err != nil {
		t.Fatal(err)
	}
	if !waitOBS(10*time.Second, func() bool { return m.canQuit(context.Background()) != nil }) {
		t.Fatal("l’enregistrement ne démarre pas")
	}
	must("window", `{"show":true}`, "shown")
	must("window", `{"show":false}`, "hidden")
	if code, _ := call("quit", `{}`); code == 204 || obsWindow() == "" {
		t.Fatal("OBS ne doit pas se fermer pendant un enregistrement")
	}
	if err := m.obs.Request(context.Background(), "StopRecord", nil, nil); err != nil {
		t.Fatal(err)
	}
	if !waitOBS(20*time.Second, func() bool { return m.canQuit(context.Background()) == nil }) {
		t.Fatal("l’enregistrement ne s’arrête pas")
	}
	must("quit", `{}`, "")
	gone := func() bool { return !obsRunning(context.Background()) }
	if !waitOBS(20*time.Second, gone) {
		t.Fatal("OBS tourne encore")
	}
	launch(`{"show":true}`, "shown")
	must("quit", `{}`, "")
	if !waitOBS(20*time.Second, gone) {
		t.Fatal("OBS tourne encore")
	}
}
