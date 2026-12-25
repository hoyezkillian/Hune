package tidy

import (
	"path/filepath"

	"golang.org/x/sys/windows"
)

// foreground donne le nom du programme de la fenêtre au premier plan ("" si inconnu).
// Seulement le nom du programme : ni le titre de la fenêtre, ni ce qu'on y fait.
func foreground() string {
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(windows.GetForegroundWindow(), &pid); err != nil || pid == 0 {
		return ""
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) != nil {
		return ""
	}
	return filepath.Base(windows.UTF16ToString(buf[:n]))
}
