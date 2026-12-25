//go:build windows

package elevate

import (
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

// Supported indique si Relaunch peut marcher ici.
func Supported() bool { return !winstore.Active() }

// Relaunch démarre une nouvelle copie du .exe en administrateur, avec ces arguments.
// L'appel attend ta réponse à la fenêtre UAC : nil = accepté, ErrCancelled = refusé.
func Relaunch(args []string) error {
	if !Supported() {
		return ErrUnsupported
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	verb, _ := windows.UTF16PtrFromString("runas")
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return err
	}
	// ComposeCommandLine ajoute les guillemets nécessaires (chemins avec espaces, OneDrive…).
	params, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(args))
	if err != nil {
		return err
	}
	dir, _ := windows.UTF16PtrFromString(filepath.Dir(exe))

	err = windows.ShellExecute(0, verb, file, params, dir, windows.SW_SHOWNORMAL)
	if errors.Is(err, windows.ERROR_CANCELLED) {
		return ErrCancelled
	}
	return err
}

// shellExecuteInfo : structure SHELLEXECUTEINFOW de Windows (absente de x/sys/windows).
type shellExecuteInfo struct {
	size       uint32
	mask       uint32
	hwnd       uintptr
	verb       *uint16
	file       *uint16
	parameters *uint16
	directory  *uint16
	show       int32
	instApp    uintptr
	idList     uintptr
	class      *uint16
	keyClass   uintptr
	hotKey     uint32
	icon       uintptr
	process    windows.Handle
}

const (
	seeMaskNoCloseProcess = 0x40  // garder une poignée sur le processus, pour attendre sa fin
	seeMaskNoAsync        = 0x100 // attendre la réponse à la fenêtre UAC avant de rendre la main
)

var procShellExecuteEx = windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteExW")

// Run lance une copie de Hune en administrateur pour UNE seule action, attend sa fin et
// renvoie son code de sortie. L'agent, lui, garde ses droits normaux : pas de redémarrage.
func Run(args []string) (int, error) {
	if !Supported() {
		return 0, ErrUnsupported
	}
	exe, err := os.Executable()
	if err != nil {
		return 0, err
	}
	verb, _ := windows.UTF16PtrFromString("runas")
	file, err := windows.UTF16PtrFromString(exe)
	if err != nil {
		return 0, err
	}
	params, err := windows.UTF16PtrFromString(windows.ComposeCommandLine(args))
	if err != nil {
		return 0, err
	}
	info := shellExecuteInfo{mask: seeMaskNoCloseProcess | seeMaskNoAsync, verb: verb, file: file, parameters: params, show: windows.SW_HIDE}
	info.size = uint32(unsafe.Sizeof(info))
	if ok, _, err := procShellExecuteEx.Call(uintptr(unsafe.Pointer(&info))); ok == 0 {
		if errors.Is(err, windows.ERROR_CANCELLED) {
			return 0, ErrCancelled
		}
		return 0, err
	}
	if info.process == 0 {
		return 0, errors.New("no process handle")
	}
	defer windows.CloseHandle(info.process)
	ev, err := windows.WaitForSingleObject(info.process, 60_000)
	if err != nil {
		return 0, err
	}
	if ev != windows.WAIT_OBJECT_0 {
		return 0, errors.New("timeout")
	}
	var code uint32
	if err := windows.GetExitCodeProcess(info.process, &code); err != nil {
		return 0, err
	}
	return int(code), nil
}
