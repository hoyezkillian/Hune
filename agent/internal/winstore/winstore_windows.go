package winstore

import (
	"os"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var procFamily = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetCurrentPackageFamilyName")

// Family : le nom du paquet donné par le Store, "" si Hune.exe a été téléchargé sur le site.
var Family = sync.OnceValue(func() string {
	if f := packageFamily(); f != "" {
		return f
	}
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	return familyFromPath(exe)
})

// packageFamily demande à Windows l'identité de ce programme. Sans paquet, il répond une erreur.
func packageFamily() string {
	buf := make([]uint16, 256)
	n := uint32(len(buf))
	if rc, _, _ := procFamily.Call(uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&buf[0]))); syscall.Errno(rc) != windows.ERROR_SUCCESS {
		return ""
	}
	return windows.UTF16ToString(buf)
}

func localAppData() string {
	if dir, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, windows.KF_FLAG_NO_PACKAGE_REDIRECTION); err == nil {
		return dir
	}
	return os.Getenv("LOCALAPPDATA")
}
