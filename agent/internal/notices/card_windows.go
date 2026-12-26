package notices

// La carte posée par-dessus un jeu, dessinée avec l'API Windows (user32, gdi32). Elle ressemble à une
// notification Windows, en bas à droite. Règles à garder : rien n'est ajouté dans le jeu ; elle ne
// prend ni le clavier ni les clics ; elle est absente des captures, donc du live.

import (
	"log"
	"runtime"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const Supported = true

var (
	user32  = windows.NewLazySystemDLL("user32.dll")
	gdi32   = windows.NewLazySystemDLL("gdi32.dll")
	dwmapi  = windows.NewLazySystemDLL("dwmapi.dll")
	shcore  = windows.NewLazySystemDLL("shcore.dll")
	shell32 = windows.NewLazySystemDLL("shell32.dll")
	winmm   = windows.NewLazySystemDLL("winmm.dll")

	procRegisterClass     = user32.NewProc("RegisterClassExW")
	procCreateWindow      = user32.NewProc("CreateWindowExW")
	procDefWindow         = user32.NewProc("DefWindowProcW")
	procDestroyWindow     = user32.NewProc("DestroyWindow")
	procGetMessage        = user32.NewProc("GetMessageW")
	procDispatchMessage   = user32.NewProc("DispatchMessageW")
	procPostQuit          = user32.NewProc("PostQuitMessage")
	procShowWindow        = user32.NewProc("ShowWindow")
	procSetWindowPos      = user32.NewProc("SetWindowPos")
	procSetTimer          = user32.NewProc("SetTimer")
	procSetLayered        = user32.NewProc("SetLayeredWindowAttributes")
	procSetAffinity       = user32.NewProc("SetWindowDisplayAffinity")
	procGetForeground     = user32.NewProc("GetForegroundWindow")
	procMonitorFromWindow = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfo    = user32.NewProc("GetMonitorInfoW")
	procSetThreadDpi      = user32.NewProc("SetThreadDpiAwarenessContext")
	procBeginPaint        = user32.NewProc("BeginPaint")
	procEndPaint          = user32.NewProc("EndPaint")
	procFillRect          = user32.NewProc("FillRect")
	procDrawText          = user32.NewProc("DrawTextW")
	procDrawIcon          = user32.NewProc("DrawIconEx")
	procLoadImage         = user32.NewProc("LoadImageW")
	procDestroyIcon       = user32.NewProc("DestroyIcon")
	procGetDC             = user32.NewProc("GetDC")
	procReleaseDC         = user32.NewProc("ReleaseDC")
	procCreateFont        = gdi32.NewProc("CreateFontW")
	procSolidBrush        = gdi32.NewProc("CreateSolidBrush")
	procSelectObject      = gdi32.NewProc("SelectObject")
	procDeleteObject      = gdi32.NewProc("DeleteObject")
	procSetTextColor      = gdi32.NewProc("SetTextColor")
	procSetBkMode         = gdi32.NewProc("SetBkMode")
	procDwmSetAttribute   = dwmapi.NewProc("DwmSetWindowAttribute")
	procGetDpiForMonitor  = shcore.NewProc("GetDpiForMonitor")
	procUserState         = shell32.NewProc("SHQueryUserNotificationState")
	procPlaySound         = winmm.NewProc("PlaySoundW")
	procGetModuleHandle   = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW")
)

const (
	wmDestroy, wmPaint, wmTimer = 0x0002, 0x000F, 0x0113
	wmNcHitTest                 = 0x0084
	htTransparent               = ^uintptr(0)

	wsPopup    = 0x80000000
	wsExStyles = 0x00000008 | 0x00000020 | 0x00000080 | 0x00080000 | 0x08000000 // topmost, transparent, toolwindow, layered, noactivate

	timerEnd, timerTop = 1, 2
	stay               = 12 * time.Second

	dtWrap, dtEllipsis, dtCalc, dtNoPrefix = 0x10, 0x8000, 0x400, 0x800
	dtSingle, dtEditControl                = 0x20, 0x2000

	background = 0x00201F1F // couleurs de Windows : bleu, vert, rouge
	titleColor = 0x00FFFFFF
	textColor  = 0x00CFCFCF
	nameColor  = 0x00A8A8A8
)

type rect struct{ Left, Top, Right, Bottom int32 }

type monitorInfo struct {
	Size          uint32
	Monitor, Work rect
	Flags         uint32
}

type wndClass struct {
	Size, Style                        uint32
	Proc                               uintptr
	ClsExtra, WndExtra                 int32
	Instance, Icon, Cursor, Background uintptr
	Menu, Name                         *uint16
	IconSm                             uintptr
}

type winMsg struct {
	Wnd            uintptr
	Message        uint32
	WParam, LParam uintptr
	Time           uint32
	X, Y           int32
	Private        uint32
}

type paint struct {
	DC        uintptr
	Erase     int32
	Area      rect
	Restore   int32
	IncUpdate int32
	Reserved  [32]byte
}

// card : la carte affichée. Une seule à la fois, sur son propre thread.
type card struct {
	title, text      string
	scale            func(int32) int32
	icon             uintptr
	bold, plain, sub uintptr
	textHeight       int32
}

type request struct {
	title, text string
	sound       bool
}

var (
	queue   = make(chan request, 8)
	begin   sync.Once
	current *card
	// opened : pour les essais, la fenêtre qui vient de s'afficher.
	opened func(hwnd uintptr)
)

func showCard(title, text string, sound bool) {
	begin.Do(func() { go serve() })
	select {
	case queue <- request{title, text, sound}:
	default: // huit cartes attendent déjà : la page de Hune garde le reste
	}
}

func serve() {
	runtime.LockOSThread() // une fenêtre Windows appartient au thread qui l'a créée
	if procSetThreadDpi.Find() == nil {
		procSetThreadDpi.Call(^uintptr(3)) // -4 : net sur chaque écran
	}
	inst, _, _ := procGetModuleHandle.Call(0)
	name, _ := windows.UTF16PtrFromString("HuneNotice")
	wc := wndClass{Proc: windows.NewCallback(wndProc), Instance: inst, Name: name}
	wc.Size = uint32(unsafe.Sizeof(wc))
	if r, _, err := procRegisterClass.Call(uintptr(unsafe.Pointer(&wc))); r == 0 {
		log.Printf("carte de rappel : %v", err)
	}
	for q := range queue {
		display(inst, name, q)
	}
}

func display(inst uintptr, class *uint16, q request) {
	front, _, _ := procGetForeground.Call()
	mon, _, _ := procMonitorFromWindow.Call(front, 1) // l'écran du jeu, sinon le principal
	info := monitorInfo{}
	info.Size = uint32(unsafe.Sizeof(info))
	procGetMonitorInfo.Call(mon, uintptr(unsafe.Pointer(&info)))
	dpi := uint32(96)
	if procGetDpiForMonitor.Find() == nil {
		var y uint32
		procGetDpiForMonitor.Call(mon, 0, uintptr(unsafe.Pointer(&dpi)), uintptr(unsafe.Pointer(&y)))
	}
	if dpi == 0 {
		dpi = 96
	}
	c := &card{title: q.title, text: q.text, scale: func(v int32) int32 { return v * int32(dpi) / 96 }}
	c.bold, c.plain, c.sub = c.font(15, 600), c.font(14, 400), c.font(12, 400)
	c.icon, _, _ = procLoadImage.Call(inst, 1, 1, uintptr(c.scale(32)), uintptr(c.scale(32)), 0) // l'icône du .exe
	defer func() {
		for _, f := range []uintptr{c.bold, c.plain, c.sub} {
			procDeleteObject.Call(f)
		}
		if c.icon != 0 {
			procDestroyIcon.Call(c.icon)
		}
	}()

	width := c.scale(364)
	c.textHeight = c.measure(width - c.scale(textLeft+16))
	height := c.scale(58) + c.textHeight + c.scale(16)
	x, y := info.Work.Right-width-c.scale(16), info.Work.Bottom-height-c.scale(16)

	current = c
	hwnd, _, err := procCreateWindow.Call(wsExStyles, uintptr(unsafe.Pointer(class)), 0, wsPopup,
		uintptr(x), uintptr(y), uintptr(width), uintptr(height), 0, 0, inst, 0)
	if hwnd == 0 {
		log.Printf("carte de rappel : %v", err)
		return
	}
	procSetLayered.Call(hwnd, 0, 246, 2)
	procSetAffinity.Call(hwnd, 0x11) // absente des captures (Windows 10 2004 et plus)
	round := uint32(2)
	procDwmSetAttribute.Call(hwnd, 33, uintptr(unsafe.Pointer(&round)), 4) // coins arrondis, Windows 11
	procShowWindow.Call(hwnd, 8)                                           // sans prendre la main
	procSetTimer.Call(hwnd, timerEnd, uintptr(stay.Milliseconds()), 0)
	procSetTimer.Call(hwnd, timerTop, 500, 0)
	if q.sound {
		playReminder()
	}
	if opened != nil {
		opened(hwnd)
	}
	var m winMsg
	for {
		r, _, _ := procGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		procDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}

const textLeft = 64 // à droite de l'icône

func (c *card) font(size, weight int32) uintptr {
	face, _ := windows.UTF16PtrFromString("Segoe UI")
	f, _, _ := procCreateFont.Call(uintptr(-c.scale(size)), 0, 0, 0, uintptr(weight), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(face)))
	return f
}

// measure : hauteur du texte, sur trois lignes au plus.
func (c *card) measure(width int32) int32 {
	if c.text == "" {
		return 0
	}
	dc, _, _ := procGetDC.Call(0)
	defer procReleaseDC.Call(0, dc)
	old, _, _ := procSelectObject.Call(dc, c.plain)
	defer procSelectObject.Call(dc, old)
	r := rect{Right: width}
	draw(dc, c.text, &r, dtWrap|dtCalc|dtNoPrefix)
	line := rect{Right: width}
	draw(dc, "Hg", &line, dtSingle|dtCalc)
	return min(r.Bottom, 3*line.Bottom)
}

func draw(dc uintptr, text string, r *rect, format uintptr) {
	s := windows.StringToUTF16(text)
	procDrawText.Call(dc, uintptr(unsafe.Pointer(&s[0])), uintptr(len(s)-1), uintptr(unsafe.Pointer(r)), format)
}

func (c *card) paint(hwnd uintptr) {
	var p paint
	dc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&p)))
	defer procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&p)))
	all := rect{Right: c.scale(364), Bottom: c.scale(400)}
	brush, _, _ := procSolidBrush.Call(background)
	procFillRect.Call(dc, uintptr(unsafe.Pointer(&all)), brush)
	procDeleteObject.Call(brush)
	if c.icon != 0 {
		procDrawIcon.Call(dc, uintptr(c.scale(16)), uintptr(c.scale(18)), c.icon, uintptr(c.scale(32)), uintptr(c.scale(32)), 0, 0, 3)
	}
	procSetBkMode.Call(dc, 1)
	old, _, _ := procSelectObject.Call(dc, c.sub)
	defer procSelectObject.Call(dc, old)
	line := func(font uintptr, color uintptr, text string, top, height int32, format uintptr) {
		procSelectObject.Call(dc, font)
		procSetTextColor.Call(dc, color)
		r := rect{c.scale(textLeft), top, c.scale(364 - 16), top + height}
		draw(dc, text, &r, format|dtNoPrefix|dtEllipsis)
	}
	line(c.sub, nameColor, "Hune", c.scale(13), c.scale(17), dtSingle)
	line(c.bold, titleColor, c.title, c.scale(31), c.scale(22), dtSingle)
	line(c.plain, textColor, c.text, c.scale(55), c.textHeight, dtWrap|dtEditControl)
}

func wndProc(hwnd uintptr, message uint32, wParam, lParam uintptr) uintptr {
	switch message {
	case wmPaint:
		if current != nil {
			current.paint(hwnd)
			return 0
		}
	case wmNcHitTest:
		return htTransparent
	case wmTimer:
		if wParam == timerTop { // un jeu peut repasser devant
			procSetWindowPos.Call(hwnd, ^uintptr(0), 0, 0, 0, 0, 0x1|0x2|0x10)
			return 0
		}
		procDestroyWindow.Call(hwnd)
		return 0
	case wmDestroy:
		procPostQuit.Call(0)
		return 0
	}
	r, _, _ := procDefWindow.Call(hwnd, uintptr(message), wParam, lParam)
	return r
}

// playReminder joue le son de rappel choisi dans Windows, sans attendre la fin.
func playReminder() {
	alias, _ := windows.UTF16PtrFromString("Notification.Reminder")
	procPlaySound.Call(uintptr(unsafe.Pointer(alias)), 0, 0x00010000|0x00200000|0x1) // SND_ALIAS | SND_SYSTEM | SND_ASYNC
}

// fullScreen : un jeu ou une vidéo occupe tout l'écran. Windows garde alors ses notifications de côté.
func fullScreen() bool {
	var state uint32
	if r, _, _ := procUserState.Call(uintptr(unsafe.Pointer(&state))); r != 0 {
		return false
	}
	return state == 2 || state == 3 // QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN
}
