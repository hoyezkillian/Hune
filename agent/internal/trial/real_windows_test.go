package trial

import (
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const idYes, idNo = 6, 7

// TestRealTrial : deux vrais .exe sur un Windows jetable. Il ferme le Hune ouvert sur ce PC :
// seulement avec HUNE_SYSTEM_TESTS=1.
func TestRealTrial(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS=1 pour l'essayer")
	}
	dir := t.TempDir()
	appData := filepath.Join(dir, "AppData")
	build := func(name, version string) string {
		exe := filepath.Join(dir, name)
		out, err := exec.Command("go", "build", "-ldflags", "-H windowsgui -X main.version="+version, "-o", exe, "../../cmd/hune").CombinedOutput()
		if err != nil {
			t.Fatalf("%v\n%s", err, out)
		}
		return exe
	}
	installed, trial := build("Hune.exe", "v1.0.0"), build("Hune-Essai (1).exe", "essai-test")
	start := func(exe string) chan error {
		cmd := exec.Command(exe)
		cmd.Env = append(os.Environ(), "APPDATA="+appData, "HUNE_NO_BROWSER=1")
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		done := make(chan error, 1)
		go func() { done <- cmd.Wait() }()
		t.Cleanup(func() { _ = cmd.Process.Kill() })
		return done
	}

	real := filepath.Join(appData, "hune")
	if err := os.MkdirAll(real, 0o700); err != nil {
		t.Fatal(err)
	}
	write(t, real, "language.json", `{"language":"en"}`)
	installedDone := start(installed)
	waitFor(t, "le Hune installé", running)

	// « Non » : l'essai s'en va, l'autre reste.
	refused := start(trial)
	answer(t, idNo)
	ended(t, "l'essai refusé", refused)
	if !running() {
		t.Fatal("le Hune installé a été fermé malgré le refus")
	}
	if read(filepath.Join(appData, "hune-essai"), "language.json") != "" {
		t.Error("réglages copiés malgré le refus")
	}

	// « Oui » : l'autre se ferme proprement, l'essai prend sa suite avec ses réglages.
	trialDone := start(trial)
	answer(t, idYes)
	ended(t, "le Hune installé", installedDone)
	page := ""
	waitFor(t, "l'essai", func() bool {
		res, err := http.Get("http://" + Addr + "/launcher")
		if err != nil {
			return false
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		page = string(b)
		return res.StatusCode == http.StatusOK
	})
	if !strings.Contains(page, "essai-test") || !strings.Contains(page, `<html lang="en">`) {
		t.Error("l'essai n'a pas sa version, ou pas la langue du Hune installé")
	}
	essai := filepath.Join(appData, "hune-essai")
	if a, b := read(real, "token"), read(essai, "token"); a == "" || b == "" || a == b {
		t.Error("chaque Hune doit avoir son jeton")
	}
	waitFor(t, "l'icône de l'essai", func() bool {
		quit()
		select {
		case <-trialDone:
			return true
		default:
			return false
		}
	})
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for range 150 {
		if ok() {
			return
		}
		time.Sleep(200 * time.Millisecond)
	}
	t.Fatalf("%s : rien après 30 s", what)
}

func ended(t *testing.T, what string, done chan error) {
	t.Helper()
	select {
	case err := <-done:
		if err != nil {
			t.Errorf("%s : %v", what, err)
		}
	case <-time.After(30 * time.Second):
		t.Fatalf("%s tourne encore", what)
	}
}

// answer attend la question à l'écran et clique sur un de ses boutons.
func answer(t *testing.T, button uintptr) {
	t.Helper()
	class, _ := windows.UTF16PtrFromString("#32770") // boîte de dialogue de Windows
	title, _ := windows.UTF16PtrFromString("Hune")
	waitFor(t, "la question", func() bool {
		w, _, _ := procFindWindowEx.Call(0, 0, uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(title)))
		if w == 0 {
			return false
		}
		procPostMessage.Call(w, 0x0111, button, 0) // WM_COMMAND
		return true
	})
	time.Sleep(500 * time.Millisecond)
}
