package live

// La fenêtre d'OBS : visible, ou cachée près de l'horloge. Cacher la fenêtre de force
// (ShowWindow) tromperait OBS, qui la croirait toujours là. Hune fait donc comme un clic sur
// l'icône d'OBS près de l'horloge : il envoie à OBS le message que Windows lui enverrait.

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32           = windows.NewLazySystemDLL("user32.dll")
	procPostMessage  = user32.NewProc("PostMessageW")
	procGetText      = user32.NewProc("GetWindowTextW")
	procGetWindowLng = user32.NewProc("GetWindowLongW")
	procSetWindowPos = user32.NewProc("SetWindowPos")
	procShowWindow   = user32.NewProc("ShowWindow")
	procIsIconic     = user32.NewProc("IsIconic")

	obsTitle = regexp.MustCompile(`^OBS (Studio )?\d`) // « OBS 32.0.4 - Profil : … »

	enumCallback = windows.NewCallback(enumWindow) // créé une seule fois (nombre limité)
	enumMu       sync.Mutex
	enumFound    obsHandles // protégé par enumMu
)

const (
	wmClose      = 0x0010
	trayMessage  = 0x8000 + 101 // message de l'icône, choisi par Qt (l'outil qui dessine OBS)
	trayClick    = 0x0400       // NIN_SELECT : clic gauche
	swRestore    = 9
	wsExTopmost  = 0x0008
	hwndTop      = ^uintptr(0) // -1 : devant toutes les fenêtres
	hwndNoTop    = ^uintptr(1) // -2 : place normale
	swpKeepPlace = 0x0001 | 0x0002
)

type obsHandles struct{ main, tray windows.HWND }

func enumWindow(h windows.HWND, _ uintptr) uintptr {
	var buf [256]uint16
	n, err := windows.GetClassName(h, &buf[0], int32(len(buf)))
	if err != nil {
		return 1
	}
	class := windows.UTF16ToString(buf[:n])
	tray := strings.Contains(class, "TrayIconMessageWindow")
	if !tray && !strings.HasPrefix(class, "Qt") {
		return 1
	}
	if !tray {
		// Lire un titre n'attend pas OBS : Windows en garde une copie.
		n, _, _ := procGetText.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
		if !obsTitle.MatchString(windows.UTF16ToString(buf[:n])) {
			return 1
		}
	}
	if !ownedByOBS(h) {
		return 1
	}
	if tray {
		enumFound.tray = h
	} else {
		enumFound.main = h
	}
	return 1 // continuer l'énumération
}

func ownedByOBS(h windows.HWND) bool {
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(h, &pid); err != nil {
		return false
	}
	p, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(p)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(p, 0, &buf[0], &n) != nil {
		return false
	}
	exe := strings.ToLower(windows.UTF16ToString(buf[:n]))
	return strings.HasSuffix(exe, `\obs64.exe`) || strings.HasSuffix(exe, `\obs32.exe`)
}

func findOBS() obsHandles {
	enumMu.Lock()
	defer enumMu.Unlock()
	enumFound = obsHandles{}
	_ = windows.EnumWindows(enumCallback, nil)
	return enumFound
}

// obsWindow : "shown", "hidden", ou "" si OBS n'a pas (encore) de fenêtre sur ce PC.
func obsWindow() string {
	switch h := findOBS().main; {
	case h == 0:
		return ""
	case windows.IsWindowVisible(h):
		return "shown"
	}
	return "hidden"
}

var (
	errOBSAdmin  = errors.New("OBS est lancé en administrateur, Hune ne peut pas toucher à sa fenêtre : ferme OBS, puis relance-le d’ici")
	errOBSClosed = errors.New("OBS n’est pas ouvert sur ce PC")
)

func post(h windows.HWND, msg, wparam, lparam uintptr) error {
	if ok, _, err := procPostMessage.Call(uintptr(h), msg, wparam, lparam); ok == 0 {
		if errors.Is(err, windows.ERROR_ACCESS_DENIED) {
			return errOBSAdmin
		}
		return errors.New("OBS ne répond pas : réessaie")
	}
	return nil
}

// waitOBS attend qu'OBS ait fait ce qu'on lui demande.
func waitOBS(limit time.Duration, done func() bool) bool {
	for end := time.Now().Add(limit); time.Now().Before(end); time.Sleep(100 * time.Millisecond) {
		if done() {
			return true
		}
	}
	return done()
}

func showOBS(show bool) error {
	f := findOBS()
	if f.main == 0 {
		return errOBSClosed
	}
	if windows.IsWindowVisible(f.main) != show {
		// OBS répond déjà pendant qu'il démarre, un peu avant de poser son icône.
		if !waitOBS(4*time.Second, func() bool { f = findOBS(); return f.main == 0 || f.tray != 0 }) || f.main == 0 {
			return errors.New("OBS n’a pas d’icône près de l’horloge : dans OBS, ouvre Paramètres › Général et active la zone de notification")
		}
		if err := post(f.tray, trayMessage, 0, trayClick); err != nil {
			return err
		}
		if !waitOBS(4*time.Second, func() bool { return windows.IsWindowVisible(f.main) == show }) {
			return errors.New("OBS ne répond pas : clique sur son icône près de l’horloge")
		}
	}
	if show {
		raise(f.main)
	}
	return nil
}

// raise met OBS devant. Windows interdit à un programme en arrière-plan de prendre la main :
// passer un instant « toujours au premier plan » suffit pour que la fenêtre se voie.
func raise(h windows.HWND) {
	if min, _, _ := procIsIconic.Call(uintptr(h)); min != 0 {
		procShowWindow.Call(uintptr(h), swRestore)
	}
	exStyle := -20 // GWL_EXSTYLE
	if s, _, _ := procGetWindowLng.Call(uintptr(h), uintptr(exStyle)); s&wsExTopmost != 0 {
		return // déjà « toujours au premier plan », réglé dans OBS
	}
	procSetWindowPos.Call(uintptr(h), hwndTop, 0, 0, 0, 0, swpKeepPlace)
	procSetWindowPos.Call(uintptr(h), hwndNoTop, 0, 0, 0, 0, swpKeepPlace)
}

// closeOBS demande à OBS de se fermer, comme la croix : il enregistre ses scènes avant.
func closeOBS() error {
	h := findOBS().main
	if h == 0 {
		return errOBSClosed
	}
	if err := post(h, wmClose, 0, 0); err != nil {
		return err
	}
	if !waitOBS(10*time.Second, func() bool { return findOBS().main == 0 && !obsRunning(context.Background()) }) {
		return errors.New("OBS ne s’est pas encore fermé : regarde s’il te pose une question")
	}
	return nil
}
