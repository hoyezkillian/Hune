//go:build windows

package launcher

import (
	"runtime"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Placement des fenêtres par l'API Windows. Les options --window-position et
// --start-maximized ne suffisent pas : si Edge/Chrome tourne déjà avec le profil de Hune
// (la fenêtre de choix est encore ouverte quand on clique sur « Application »), il reçoit
// la nouvelle commande mais garde les options de son premier lancement. On retrouve donc
// la nouvelle fenêtre par son titre, puis on la centre ou on l'agrandit nous-mêmes.
var (
	user32                  = windows.NewLazySystemDLL("user32.dll")
	procGetWindowText       = user32.NewProc("GetWindowTextW")
	procGetWindowRect       = user32.NewProc("GetWindowRect")
	procSetWindowPos        = user32.NewProc("SetWindowPos")
	procShowWindow          = user32.NewProc("ShowWindow")
	procMonitorFromWindow   = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfo      = user32.NewProc("GetMonitorInfoW")
	procSystemParametersInf = user32.NewProc("SystemParametersInfoW")
	procIsIconic            = user32.NewProc("IsIconic")
	procSetForeground       = user32.NewProc("SetForegroundWindow")
	procSendInput           = user32.NewProc("SendInput")
	procSetThreadDpiContext = user32.NewProc("SetThreadDpiAwarenessContext")

	enumCallback = windows.NewCallback(enumWindow) // créé une seule fois (nombre de callbacks limité)
	enumResult   map[uintptr]bool                  // rempli par enumWindow, protégé par enumLock
	enumBest     int                               // pareil : la fenêtre à remettre devant (showRank)
	enumShow     uintptr
	enumLock     = make(chan struct{}, 1)
)

const (
	swMaximize              = 3
	swRestore               = 9
	swpNoSize               = 0x0001
	swpNoZOrder             = 0x0004
	swpNoActivate           = 0x0010
	monitorDefaultToNearest = 2
	spiGetWorkArea          = 0x0030
)

type rect struct{ Left, Top, Right, Bottom int32 }

type monitorInfo struct {
	Size    uint32
	Monitor rect
	Work    rect // zone de travail : l'écran sans la barre des tâches
	Flags   uint32
}

func enumWindow(hwnd uintptr, _ uintptr) uintptr {
	h := windows.HWND(hwnd)
	if !windows.IsWindowVisible(h) {
		return 1
	}
	var class [64]uint16
	if _, err := windows.GetClassName(h, &class[0], int32(len(class))); err != nil {
		return 1
	}
	var title [256]uint16
	procGetWindowText.Call(hwnd, uintptr(unsafe.Pointer(&title[0])), uintptr(len(title)))
	c, name := windows.UTF16ToString(class[:]), windows.UTF16ToString(title[:])
	if isHuneWindow(c, name) {
		enumResult[hwnd] = true
	}
	if rank := showRank(c, name); rank > enumBest { // de la plus haute à la plus basse : la première gagne
		enumBest, enumShow = rank, hwnd
	}
	return 1 // continuer l'énumération
}

// huneWindows liste les fenêtres Hune déjà ouvertes, pour reconnaître la prochaine.
func huneWindows() map[uintptr]bool {
	enumLock <- struct{}{}
	defer func() { <-enumLock }()
	enumResult = map[uintptr]bool{}
	_ = windows.EnumWindows(enumCallback, nil)
	return enumResult
}

// ShowOpen remet devant la fenêtre où Hune est déjà ouvert. false : il n'y en a pas.
func ShowOpen() bool {
	enumLock <- struct{}{}
	enumResult, enumBest, enumShow = map[uintptr]bool{}, 0, 0
	_ = windows.EnumWindows(enumCallback, nil)
	h := enumShow
	<-enumLock
	if h == 0 {
		return false
	}
	if min, _, _ := procIsIconic.Call(h); min != 0 {
		procShowWindow.Call(h, swRestore)
	}
	procSetForeground.Call(h)
	if windows.GetForegroundWindow() != windows.HWND(h) {
		// Windows ne laisse passer devant que le programme qui vient de recevoir une touche ou un
		// clic. Un mouvement de souris vide, envoyé par nous, suffit pour l'être.
		var input [40]byte
		procSendInput.Call(1, uintptr(unsafe.Pointer(&input[0])), unsafe.Sizeof(input))
		procSetForeground.Call(h)
	}
	return true
}

// arrange attend (15 s au plus) qu'une nouvelle fenêtre Hune apparaisse, puis la place.
func arrange(before map[uintptr]bool, p placement) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	// Coordonnées en vrais pixels, même sur un écran à 125 % ou 150 % (Windows 10 1607+).
	if procSetThreadDpiContext.Find() == nil {
		old, _, _ := procSetThreadDpiContext.Call(^uintptr(3)) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
		defer procSetThreadDpiContext.Call(old)
	}
	for deadline := time.Now().Add(15 * time.Second); time.Now().Before(deadline); {
		time.Sleep(150 * time.Millisecond)
		for h := range huneWindows() {
			if before[h] {
				continue
			}
			if p == placeMaximize {
				procShowWindow.Call(h, swMaximize)
			} else {
				center(h)
			}
			return
		}
	}
}

// center place la fenêtre au milieu de l'écran où elle s'est ouverte.
func center(h uintptr) {
	var r rect
	if ok, _, _ := procGetWindowRect.Call(h, uintptr(unsafe.Pointer(&r))); ok == 0 {
		return
	}
	mon, _, _ := procMonitorFromWindow.Call(h, monitorDefaultToNearest)
	mi := monitorInfo{Size: uint32(unsafe.Sizeof(monitorInfo{}))}
	if ok, _, _ := procGetMonitorInfo.Call(mon, uintptr(unsafe.Pointer(&mi))); ok == 0 {
		return
	}
	x, y := centerIn(mi.Work.Left, mi.Work.Top, mi.Work.Right, mi.Work.Bottom, r.Right-r.Left, r.Bottom-r.Top)
	procSetWindowPos.Call(h, 0, uintptr(x), uintptr(y), 0, 0, swpNoSize|swpNoZOrder|swpNoActivate)
}

// screenCenter calcule la position de départ d'une fenêtre w×h centrée sur l'écran principal,
// pour l'option --window-position (le programme n'est pas « DPI aware » : Windows renvoie des
// unités mises à l'échelle, les mêmes que celles de Chrome/Edge).
func screenCenter(w, h int) (x, y int, ok bool) {
	var r rect
	if res, _, _ := procSystemParametersInf.Call(spiGetWorkArea, 0, uintptr(unsafe.Pointer(&r)), 0); res == 0 {
		return 0, 0, false
	}
	cx, cy := centerIn(r.Left, r.Top, r.Right, r.Bottom, int32(w), int32(h))
	return int(cx), int(cy), true
}
