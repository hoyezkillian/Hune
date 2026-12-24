//go:build windows

package care

import (
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// La corbeille s'ouvre-t-elle vraiment ? En CI seulement : le test ouvre une fenêtre à l'écran.
func TestOpenBinShowsAWindow(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS=1 pour ouvrir une vraie fenêtre")
	}
	find := windows.NewLazySystemDLL("user32.dll").NewProc("FindWindowW")
	title := windows.NewLazySystemDLL("user32.dll").NewProc("GetWindowTextW")
	class, _ := windows.UTF16PtrFromString("CabinetWClass") // fenêtre de l'Explorateur de fichiers
	if err := openBin(); err != nil {
		t.Fatal(err)
	}
	for range 60 {
		if h, _, _ := find.Call(uintptr(unsafe.Pointer(class)), 0); h != 0 {
			time.Sleep(time.Second)
			buf := make([]uint16, 200)
			_, _, _ = title.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
			t.Logf("fenêtre ouverte : %q", windows.UTF16ToString(buf))
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
	t.Fatal("aucune fenêtre ouverte")
}
