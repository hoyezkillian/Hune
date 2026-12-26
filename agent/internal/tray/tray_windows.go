//go:build windows

package tray

import (
	"context"
	"runtime"
	"sync/atomic"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Appels directs à l'API Windows (user32 / shell32), sans bibliothèque extérieure.
var (
	user32  = windows.NewLazySystemDLL("user32.dll")
	shell32 = windows.NewLazySystemDLL("shell32.dll")

	procRegisterClassEx     = user32.NewProc("RegisterClassExW")
	procCreateWindowEx      = user32.NewProc("CreateWindowExW")
	procDefWindowProc       = user32.NewProc("DefWindowProcW")
	procDestroyWindow       = user32.NewProc("DestroyWindow")
	procGetMessage          = user32.NewProc("GetMessageW")
	procTranslateMessage    = user32.NewProc("TranslateMessage")
	procDispatchMessage     = user32.NewProc("DispatchMessageW")
	procPostMessage         = user32.NewProc("PostMessageW")
	procPostQuitMessage     = user32.NewProc("PostQuitMessage")
	procRegisterWindowMsg   = user32.NewProc("RegisterWindowMessageW")
	procCreatePopupMenu     = user32.NewProc("CreatePopupMenu")
	procAppendMenu          = user32.NewProc("AppendMenuW")
	procSetMenuDefaultItem  = user32.NewProc("SetMenuDefaultItem")
	procTrackPopupMenu      = user32.NewProc("TrackPopupMenu")
	procDestroyMenu         = user32.NewProc("DestroyMenu")
	procSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	procGetCursorPos        = user32.NewProc("GetCursorPos")
	procLoadImage           = user32.NewProc("LoadImageW")
	procGetSystemMetrics    = user32.NewProc("GetSystemMetrics")
	procShellNotifyIcon     = shell32.NewProc("Shell_NotifyIconW")
	procGetModuleHandle     = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetModuleHandleW")
	taskbarCreated          uint32 // message envoyé quand l'Explorateur redémarre : on remet l'icône
)

const (
	wmDestroy     = 0x0002
	wmClose       = 0x0010
	wmCommand     = 0x0111
	wmLButtonUp   = 0x0202
	wmRButtonUp   = 0x0205
	wmApp         = 0x8000
	wmTrayIcon    = wmApp + 1
	wmNotify      = wmApp + 2
	balloonClick  = 0x0405 // NIN_BALLOONUSERCLICK
	nimAdd        = 0
	nimModify     = 1
	nimDelete     = 2
	nifMessage    = 0x01
	nifIcon       = 0x02
	nifTip        = 0x04
	nifInfo       = 0x10
	niifUser      = 0x04
	niifNoSound   = 0x10
	niifLargeIcon = 0x20
	mfString      = 0x0000
	mfGrayed      = 0x0001
	mfSeparator   = 0x0800
	tpmRightAlign = 0x0008
	tpmBottom     = 0x0020
	tpmReturnCmd  = 0x0100
	imageIcon     = 1
	smCxSmIcon    = 49
	smCySmIcon    = 50

	cmdOpen = 1
	cmdQuit = 2
)

type wndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   windows.Handle
	Icon       windows.Handle
	Cursor     windows.Handle
	Background windows.Handle
	MenuName   *uint16
	ClassName  *uint16
	IconSm     windows.Handle
}

// notifyIconData : NOTIFYICONDATAW (Windows Vista et plus).
type notifyIconData struct {
	Size            uint32
	Wnd             windows.HWND
	ID              uint32
	Flags           uint32
	CallbackMessage uint32
	Icon            windows.Handle
	Tip             [128]uint16
	State           uint32
	StateMask       uint32
	Info            [256]uint16
	Version         uint32
	InfoTitle       [64]uint16
	InfoFlags       uint32
	GUIDItem        windows.GUID
	BalloonIcon     windows.Handle
}

type msg struct {
	Wnd     windows.HWND
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      struct{ X, Y int32 }
	Private uint32
}

// état de l'icône (une seule par programme)
var (
	opts Options
	nid  notifyIconData
	hwnd windows.HWND
)

// Run affiche l'icône et traite ses clics jusqu'à « Quitter » ou la fin de ctx.
func Run(ctx context.Context, o Options) {
	// Une fenêtre Windows appartient au thread qui l'a créée : on reste sur le même.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	opts = o

	inst, _, _ := procGetModuleHandle.Call(0)
	className, _ := windows.UTF16PtrFromString("HuneTray")
	wc := wndClassEx{WndProc: windows.NewCallback(wndProc), Instance: windows.Handle(inst), ClassName: className}
	wc.Size = uint32(unsafe.Sizeof(wc))
	if r, _, _ := procRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc))); r == 0 {
		<-ctx.Done()
		return
	}
	tc, _ := windows.UTF16PtrFromString("TaskbarCreated")
	r, _, _ := procRegisterWindowMsg.Call(uintptr(unsafe.Pointer(tc)))
	taskbarCreated = uint32(r)

	// Fenêtre invisible : elle ne sert qu'à recevoir les clics sur l'icône.
	w, _, _ := procCreateWindowEx.Call(0, uintptr(unsafe.Pointer(className)), uintptr(unsafe.Pointer(className)),
		0, 0, 0, 0, 0, 0, 0, inst, 0)
	if w == 0 {
		<-ctx.Done()
		return
	}
	hwnd = windows.HWND(w)

	// Icône du .exe (ressource n° 1, voir tools/winres), en petite taille.
	cx, _, _ := procGetSystemMetrics.Call(smCxSmIcon)
	cy, _, _ := procGetSystemMetrics.Call(smCySmIcon)
	icon, _, _ := procLoadImage.Call(inst, 1, imageIcon, cx, cy, 0)

	nid = notifyIconData{Wnd: hwnd, ID: 1, Flags: nifMessage | nifIcon | nifTip, CallbackMessage: wmTrayIcon, Icon: windows.Handle(icon)}
	nid.Size = uint32(unsafe.Sizeof(nid))
	copy(nid.Tip[:len(nid.Tip)-1], windows.StringToUTF16(o.Tooltip))
	add()
	if o.Notice != "" {
		showNotice(notice{title: "Hune", text: o.Notice, sound: true})
	}
	target.Store(uintptr(hwnd))
	defer target.Store(0)
	procPostMessage.Call(uintptr(hwnd), wmNotify, 0, 0) // celles arrivées avant l'icône

	go func() {
		<-ctx.Done()
		procPostMessage.Call(uintptr(hwnd), wmClose, 0, 0)
	}()

	var m msg
	for {
		r, _, _ := procGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 { // WM_QUIT ou erreur
			return
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		procDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func add() {
	procShellNotifyIcon.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
}

type notice struct {
	title, text string
	sound       bool
}

var (
	notices = make(chan notice, 8)
	target  atomic.Uintptr // la fenêtre de l'icône, 0 si elle n'est pas là
)

// Notify affiche une notification Windows. Un clic dessus ouvre Hune.
func Notify(title, text string, sound bool) {
	select {
	case notices <- notice{title, text, sound}:
	default:
		return
	}
	if w := target.Load(); w != 0 {
		procPostMessage.Call(w, wmNotify, 0, 0)
	}
}

// showNotice : la bulle de Windows (« Hune tourne en arrière-plan… »).
func showNotice(what notice) {
	n := nid
	n.Flags = nifInfo
	copy(n.InfoTitle[:len(n.InfoTitle)-1], windows.StringToUTF16(what.title))
	copy(n.Info[:len(n.Info)-1], windows.StringToUTF16(what.text))
	n.InfoFlags = niifUser | niifLargeIcon
	if !what.sound {
		n.InfoFlags |= niifNoSound
	}
	procShellNotifyIcon.Call(nimModify, uintptr(unsafe.Pointer(&n)))
}

func wndProc(w windows.HWND, message uint32, wParam, lParam uintptr) uintptr {
	switch {
	case message == wmTrayIcon:
		switch lParam & 0xFFFF {
		case wmLButtonUp, balloonClick:
			go opts.OnOpen()
		case wmRButtonUp:
			showMenu()
		}
		return 0
	case message == wmNotify:
		for {
			select {
			case n := <-notices:
				showNotice(n)
				continue
			default:
			}
			return 0
		}
	case message == wmCommand:
		switch wParam & 0xFFFF {
		case cmdOpen:
			go opts.OnOpen()
		case cmdQuit:
			go opts.OnQuit()
		}
		return 0
	case message == wmClose:
		procDestroyWindow.Call(uintptr(w))
		return 0
	case message == wmDestroy:
		procShellNotifyIcon.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
		procPostQuitMessage.Call(0)
		return 0
	case message == taskbarCreated && taskbarCreated != 0:
		add()
		return 0
	}
	r, _, _ := procDefWindowProc.Call(uintptr(w), uintptr(message), wParam, lParam)
	return r
}

func showMenu() {
	menu, _, _ := procCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	defer procDestroyMenu.Call(menu)
	item := func(flags uintptr, id uintptr, text string) {
		var p uintptr
		if text != "" {
			s, _ := windows.UTF16PtrFromString(text)
			p = uintptr(unsafe.Pointer(s))
		}
		procAppendMenu.Call(menu, flags, id, p)
	}
	item(mfString|mfGrayed, 0, opts.Tooltip)
	item(mfSeparator, 0, "")
	item(mfString, cmdOpen, i18n.T("Ouvrir Hune"))
	item(mfString, cmdQuit, i18n.T("Quitter"))
	procSetMenuDefaultItem.Call(menu, cmdOpen, 0) // en gras, comme le clic sur l'icône

	var pt struct{ X, Y int32 }
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	// Sans SetForegroundWindow, le menu ne se ferme pas quand on clique ailleurs.
	procSetForegroundWindow.Call(uintptr(hwnd))
	cmd, _, _ := procTrackPopupMenu.Call(menu, tpmRightAlign|tpmBottom|tpmReturnCmd, uintptr(pt.X), uintptr(pt.Y), 0, uintptr(hwnd), 0)
	if cmd != 0 {
		procPostMessage.Call(uintptr(hwnd), wmCommand, cmd, 0)
	}
}
