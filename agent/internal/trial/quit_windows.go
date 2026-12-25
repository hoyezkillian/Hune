//go:build windows

package trial

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32           = windows.NewLazySystemDLL("user32.dll")
	procFindWindowEx = user32.NewProc("FindWindowExW")
	procPostMessage  = user32.NewProc("PostMessageW")
)

// quit choisit « Quitter » dans le menu de l'icône de Hune (package tray) : il s'arrête
// proprement, comme après un clic. L'essai n'a pas encore son icône : c'est forcément l'autre.
func quit() {
	const wmCommand, cmdQuit = 0x0111, 2
	class, _ := windows.UTF16PtrFromString("HuneTray")
	for w := uintptr(0); ; {
		w, _, _ = procFindWindowEx.Call(0, w, uintptr(unsafe.Pointer(class)), 0)
		if w == 0 {
			return
		}
		procPostMessage.Call(w, wmCommand, cmdQuit, 0)
	}
}
