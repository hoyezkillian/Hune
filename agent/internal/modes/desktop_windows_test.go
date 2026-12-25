//go:build windows

package modes

// Essai sur un vrai Windows (job « windows » de la CI) : de petites fenêtres réagissent à la
// croix de trois façons, comme les vrais logiciels.

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const windowEnv = "HUNE_TEST_WINDOW"

func TestMain(m *testing.M) {
	if how := os.Getenv(windowEnv); how != "" {
		showWindow(how)
		return
	}
	os.Exit(m.Run())
}

// showWindow affiche une fenêtre. how : ce qu'elle fait quand on clique sur la croix.
func showWindow(how string) {
	runtime.LockOSThread()
	class, _ := windows.UTF16PtrFromString("STATIC")
	title, _ := windows.UTF16PtrFromString("Hune test " + how)
	const popupVisible = 0x80000000 | 0x10000000
	hwnd, _, _ := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), uintptr(unsafe.Pointer(title)), popupVisible, 0, 0, 200, 100, 0, 0, 0, 0)
	if hwnd == 0 {
		os.Exit(3)
	}
	var msg struct {
		hwnd    uintptr
		message uint32
		wParam  uintptr
		lParam  uintptr
		time    uint32
		x, y    int32
		private uint32
	}
	time.AfterFunc(time.Minute, func() { os.Exit(4) })
	for {
		user32.NewProc("GetMessageW").Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if msg.message == wmClose {
			switch how {
			case "clean":
				return
			case "tray":
				user32.NewProc("ShowWindow").Call(hwnd, 0)
			}
			continue // « dirty » garde sa fenêtre : elle demande « Enregistrer ? »
		}
		user32.NewProc("DispatchMessageW").Call(uintptr(unsafe.Pointer(&msg)))
	}
}

func TestWindowsClosesLikeTheCross(t *testing.T) {
	bin, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	d := newDesktop(func(string) error { return nil })
	ctx := context.Background()
	kinds := []string{"clean", "dirty", "tray"}
	var list []Program
	for _, how := range kinds {
		exe := filepath.Join(dir, "hunetest-"+how+".exe")
		if err := os.WriteFile(exe, bin, 0o755); err != nil {
			t.Fatal(err)
		}
		cmd := exec.Command(exe)
		cmd.Env = append(os.Environ(), windowEnv+"="+how)
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		done := make(chan struct{})
		go func() { _ = cmd.Wait(); close(done) }()
		t.Cleanup(func() { _ = cmd.Process.Kill(); <-done })
		list = append(list, Program{"hunetest-" + how, how})
	}

	ready := func() bool {
		procs, err := d.Procs(ctx)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range list {
			if !hasWindow(named(procs, p.Name)) {
				return false
			}
		}
		return true
	}
	for end := time.Now().Add(20 * time.Second); !ready(); time.Sleep(200 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("les fenêtres d'essai n'apparaissent pas")
		}
	}

	m := newModule(filepath.Join(dir, "modes.json"), d)
	m.grace = 2 * time.Second
	res, err := m.apply(ctx, Mode{Close: list})
	if err != nil {
		t.Fatal(err)
	}
	if want := []Result{{"clean", "closed"}, {"dirty", "waiting"}, {"tray", "closed"}}; !reflect.DeepEqual(res, want) {
		t.Errorf("got %v, want %v", res, want)
	}
	time.Sleep(300 * time.Millisecond)
	procs, err := d.Procs(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(named(procs, "hunetest-dirty")) == 0 || len(named(procs, "hunetest-tray")) != 0 {
		t.Error("seul le programme qui attend une réponse doit rester ouvert")
	}
}

func TestWindowsLabelAndStartMenu(t *testing.T) {
	d := newDesktop(nil)
	if l := d.Label(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe")); l == "" {
		t.Error("description d'explorer.exe vide")
	}
	apps, err := d.Apps(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	apps = cleanApps(apps)
	if len(apps) == 0 {
		t.Fatal("menu Démarrer vide")
	}
	t.Logf("%d applis, par exemple %+v", len(apps), apps[:min(5, len(apps))])
}

// La lecture directe doit donner la même liste que Get-StartApps, en bien moins de temps.
func TestWindowsDirectStartMenuMatchesPowerShell(t *testing.T) {
	ctx := context.Background()
	begin := time.Now()
	direct, err := shellApps(ctx)
	if err != nil {
		t.Fatal(err)
	}
	fast := time.Since(begin)
	begin = time.Now()
	slow, err := powershellApps(ctx)
	if err != nil {
		t.Skipf("PowerShell n'a pas répondu : %v", err)
	}
	t.Logf("directe : %d applis en %v ; PowerShell : %d en %v", len(direct), fast, len(slow), time.Since(begin))
	ids := map[string]string{}
	for _, a := range direct {
		ids[a.ID] = a.Name
	}
	for _, a := range slow {
		if ids[a.ID] != a.Name {
			t.Errorf("%q (%s) : lecture directe = %q", a.Name, a.ID, ids[a.ID])
		}
	}
}
