package panel

// La fenêtre du panneau, dans son propre programme (hune -panel). Une simple fenêtre Windows
// « toujours au premier plan » avec la page de Hune dedans (WebView2, le moteur d'Edge fourni
// avec Windows). Elle ne touche pas au jeu : rien n'est ajouté dedans ni lu dans sa mémoire.

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
	"unsafe"

	"github.com/wailsapp/go-webview2/pkg/edge"
	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

var (
	dwmapi   = windows.NewLazySystemDLL("dwmapi.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	shcore   = windows.NewLazySystemDLL("shcore.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	procRegisterClass     = user32.NewProc("RegisterClassExW")
	procCreateWindow      = user32.NewProc("CreateWindowExW")
	procDefWindow         = user32.NewProc("DefWindowProcW")
	procDestroyWindow     = user32.NewProc("DestroyWindow")
	procGetMessage        = user32.NewProc("GetMessageW")
	procTranslateMessage  = user32.NewProc("TranslateMessage")
	procDispatchMessage   = user32.NewProc("DispatchMessageW")
	procPostMessage       = user32.NewProc("PostMessageW")
	procPostQuit          = user32.NewProc("PostQuitMessage")
	procShowWindow        = user32.NewProc("ShowWindow")
	procSetWindowPos      = user32.NewProc("SetWindowPos")
	procGetWindowRect     = user32.NewProc("GetWindowRect")
	procSetForeground     = user32.NewProc("SetForegroundWindow")
	procIsWindow          = user32.NewProc("IsWindow")
	procIsIconic          = user32.NewProc("IsIconic")
	procSetWindowLong     = user32.NewProc("SetWindowLongPtrW")
	procSetLayered        = user32.NewProc("SetLayeredWindowAttributes")
	procSetAffinity       = user32.NewProc("SetWindowDisplayAffinity")
	procSetTimer          = user32.NewProc("SetTimer")
	procKillTimer         = user32.NewProc("KillTimer")
	procReleaseCapture    = user32.NewProc("ReleaseCapture")
	procMonitorFromWindow = user32.NewProc("MonitorFromWindow")
	procGetMonitorInfo    = user32.NewProc("GetMonitorInfoW")
	procSendInput         = user32.NewProc("SendInput")
	procSetDpiContext     = user32.NewProc("SetProcessDpiAwarenessContext")
	procGetDpiForMonitor  = shcore.NewProc("GetDpiForMonitor")
	procDwmSetAttribute   = dwmapi.NewProc("DwmSetWindowAttribute")
	procCreateSolidBrush  = gdi32.NewProc("CreateSolidBrush")
	procGetModuleHandle   = kernel32.NewProc("GetModuleHandleW")
)

const (
	wmDestroy      = 0x0002
	wmMove         = 0x0003
	wmSize         = 0x0005
	wmActivate     = 0x0006
	wmTimer        = 0x0113
	wmNcLButtonDwn = 0x00A1
	wmExitSizeMove = 0x0232
	wmOrders       = 0x8000 + 1 // WM_APP + 1 : Hune a demandé quelque chose
	wmBye          = 0x8000 + 2

	wsPopup         = 0x80000000
	wsClipChildren  = 0x02000000
	wsExTopmost     = 0x00000008
	wsExTransparent = 0x00000020 // les clics passent au travers
	wsExToolWindow  = 0x00000080 // absente d'Alt+Tab et de la barre des tâches
	wsExLayered     = 0x00080000 // peut être un peu transparente
	wsExNoActivate  = 0x08000000

	swHide, swShowNA, swRestore = 0, 8, 9
	swpNoSize, swpNoMove        = 0x1, 0x2
	swpNoActivate               = 0x10
	hwndTopmost                 = ^uintptr(0)
	excludeFromCapture          = 0x11
	htCaption                   = 2

	timerLeave, timerGame, timerTop, timerIdle, timerSlow = 1, 2, 3, 4, 5

	width     = 380 // à 100 %, comme la page
	keptAlpha = 225
	idleAfter = 5 * time.Minute // fermé depuis ce temps : le programme rend sa mémoire
)

type point struct{ X, Y int32 }

type winMsg struct {
	Wnd            windows.HWND
	Message        uint32
	WParam, LParam uintptr
	Time           uint32
	Pt             point
	Private        uint32
}

type wndClass struct {
	Size, Style                        uint32
	Proc                               uintptr
	ClsExtra, WndExtra                 int32
	Instance, Icon, Cursor, Background uintptr
	Menu, Name                         *uint16
	IconSm                             uintptr
}

type monitorInfo struct {
	Size          uint32
	Monitor, Work area
	Flags         uint32
}

// host : l'état de la fenêtre. Tout se passe sur le même thread, sauf orders.
type host struct {
	hwnd  windows.HWND
	view  *edge.Chromium
	s     Settings
	state string
	ready bool // la page est affichable
	want  string
	prev  windows.HWND // la fenêtre à qui rendre la main : le jeu
	shrun bool         // le jeu s'est réduit quand on a ouvert le panneau
	focus bool         // le panneau a bien pris la main
	// Écran où le panneau s'affiche, et hauteur demandée par la page
	screen windows.HWND
	height int32

	mu     sync.Mutex
	orders []order
}

var (
	win     *host // une seule fenêtre par programme
	outLock sync.Mutex
)

func tell(e event) {
	b, _ := json.Marshal(e)
	outLock.Lock()
	defer outLock.Unlock()
	_, _ = os.Stdout.Write(append(b, '\n'))
}

// die : une erreur de WebView2 n'arrête que ce programme, jamais Hune.
func die(err error) {
	fmt.Fprintln(os.Stderr, "panneau :", err)
	tell(event{Error: "Le panneau n’a pas pu s’afficher. Réessaie, ou redémarre ton PC si ça continue."})
	os.Exit(1)
}

// RunWindow est le programme de la fenêtre. Il s'arrête avec Hune, quand son entrée se ferme.
func RunWindow() int {
	runtime.LockOSThread()
	in := bufio.NewReader(os.Stdin)
	line, err := in.ReadBytes('\n')
	var cfg setup
	if err != nil || json.Unmarshal(line, &cfg) != nil || cfg.URL == "" {
		return 2
	}
	if v, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString(""); err != nil || v == "" {
		tell(event{Error: "Il manque « WebView2 » à Windows, l’outil de Microsoft qui dessine le panneau. Installe-le depuis le site de Microsoft, puis réessaie."})
		return 1
	}
	if procSetDpiContext.Find() == nil {
		procSetDpiContext.Call(^uintptr(3)) // vrais pixels sur chaque écran (PER_MONITOR_AWARE_V2 = -4)
	}
	win = &host{s: cfg.Settings, state: stateClosed, height: 420}
	if err := win.create(); err != nil {
		die(err)
	}
	go func() {
		readLines(in, func(o order) {
			win.mu.Lock()
			win.orders = append(win.orders, o)
			win.mu.Unlock()
			procPostMessage.Call(uintptr(win.hwnd), wmOrders, 0, 0)
		})
		procPostMessage.Call(uintptr(win.hwnd), wmBye, 0, 0)
		time.Sleep(2 * time.Second) // la page ne répond plus : on part quand même
		os.Exit(0)
	}()
	win.browse(cfg)

	var m winMsg
	for {
		r, _, _ := procGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return 0
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		procDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}

func (h *host) create() error {
	name, _ := windows.UTF16PtrFromString("HunePanel")
	title, _ := windows.UTF16PtrFromString("Panneau Hune")
	instance, _, _ := procGetModuleHandle.Call(0)
	brush, _, _ := procCreateSolidBrush.Call(0x0a0b0b) // --bg, en bleu-vert-rouge : pas d'éclair blanc
	class := wndClass{Proc: windows.NewCallback(wndProc), Instance: instance, Background: brush, Name: name}
	class.Size = uint32(unsafe.Sizeof(class))
	if r, _, err := procRegisterClass.Call(uintptr(unsafe.Pointer(&class))); r == 0 {
		return err
	}
	hwnd, _, err := procCreateWindow.Call(wsExTopmost|wsExToolWindow|wsExLayered, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(title)),
		wsPopup|wsClipChildren, 0, 0, width, 420, 0, 0, instance, 0)
	if hwnd == 0 {
		return err
	}
	h.hwnd = windows.HWND(hwnd)
	round := uint32(2) // DWMWCP_ROUND : coins arrondis de Windows 11, ignoré avant
	procDwmSetAttribute.Call(hwnd, 33, uintptr(unsafe.Pointer(&round)), 4)
	h.look(false)
	h.hide(h.s.Hidden)
	return nil
}

func (h *host) browse(cfg setup) {
	v := edge.NewChromium()
	v.DataPath = cfg.DataDir
	v.SetErrorCallback(die)
	v.MessageCallback = func(msg string, _ *edge.ICoreWebView2, _ *edge.ICoreWebView2WebMessageReceivedEventArgs) { h.said(msg) }
	v.ProcessFailedCallback = func(*edge.ICoreWebView2, *edge.ICoreWebView2ProcessFailedEventArgs) {
		die(fmt.Errorf("la page s'est arrêtée"))
	}
	v.Embed(uintptr(h.hwnd)) // traite les messages en attendant : des ordres peuvent arriver pendant ce temps
	h.view = v
	v.SetBackgroundColour(0x0b, 0x0b, 0x0a, 255)
	if s, err := v.GetSettings(); err == nil {
		_ = s.PutAreDefaultContextMenusEnabled(false)
		_ = s.PutAreDevToolsEnabled(false)
		_ = s.PutIsZoomControlEnabled(false)
		_ = s.PutIsStatusBarEnabled(false)
		_ = s.PutAreBrowserAcceleratorKeysEnabled(false)
	}
	_ = v.Show()
	v.Navigate(cfg.URL)
	h.timer(timerSlow, 6*time.Second) // la page tarde : l'afficher quand même, elle dira pourquoi
}

func wndProc(hwnd windows.HWND, msg uint32, wparam, lparam uintptr) uintptr {
	h := win
	if h == nil || h.hwnd != hwnd {
		r, _, _ := procDefWindow.Call(uintptr(hwnd), uintptr(msg), wparam, lparam)
		return r
	}
	switch msg {
	case wmOrders:
		h.obey()
	case wmBye:
		procDestroyWindow.Call(uintptr(hwnd))
	case wmDestroy:
		procPostQuit.Call(0)
	case wmSize:
		if h.view != nil {
			h.view.Resize()
		}
	case wmMove:
		if h.view != nil {
			_ = h.view.NotifyParentWindowPositionChanged()
		}
	case wmExitSizeMove:
		h.dropped()
	case wmActivate:
		if wparam&0xffff == 0 {
			if h.state == stateOpen && h.focus {
				h.timer(timerLeave, 150*time.Millisecond) // peut-être un simple aller-retour
			}
		} else if h.view != nil && h.state == stateOpen {
			h.focus = true
			h.view.Focus()
		}
	case wmTimer:
		h.rang(wparam)
	default:
		r, _, _ := procDefWindow.Call(uintptr(hwnd), uintptr(msg), wparam, lparam)
		return r
	}
	return 0
}

func (h *host) timer(id uintptr, d time.Duration) {
	procSetTimer.Call(uintptr(h.hwnd), id, uintptr(d.Milliseconds()), 0)
}
func (h *host) stopTimer(id uintptr) { procKillTimer.Call(uintptr(h.hwnd), id) }

func (h *host) rang(id uintptr) {
	if id != timerTop {
		h.stopTimer(id)
	}
	switch id {
	case timerLeave: // on a cliqué ailleurs, par exemple dans le jeu
		if h.state == stateOpen && windows.GetForegroundWindow() != h.hwnd {
			h.collapse(false)
		}
	case timerGame:
		if h.state == stateOpen && h.prev != 0 && !h.shrun {
			if min, _, _ := procIsIconic.Call(uintptr(h.prev)); min != 0 {
				h.shrun = true
				h.report()
			}
		}
	case timerTop: // un jeu sans bordure se remet parfois devant tout le monde
		if h.state != stateClosed {
			procSetWindowPos.Call(uintptr(h.hwnd), hwndTopmost, 0, 0, 0, 0, swpNoMove|swpNoSize|swpNoActivate)
		}
	case timerIdle:
		if h.state == stateClosed {
			procDestroyWindow.Call(uintptr(h.hwnd))
		}
	case timerSlow:
		h.isReady()
	}
}

func (h *host) obey() {
	h.mu.Lock()
	list := h.orders
	h.orders = nil
	h.mu.Unlock()
	for _, o := range list {
		if o.Settings != nil {
			x, y := h.s.X, h.s.Y // la fenêtre sait mieux où elle est
			h.s = *o.Settings
			h.s.X, h.s.Y = x, y
			h.hide(h.s.Hidden)
			if h.state == stateKept && !h.s.Keep {
				h.close()
			}
		}
		switch o.Do {
		case "toggle":
			if h.state == stateOpen || !h.ready && h.want == "open" {
				h.collapse(true)
			} else {
				h.open()
			}
		case "open":
			h.open()
		case "voice":
			h.voice()
		case "close":
			h.want = ""
			h.close()
		}
	}
}

// said : ce que la page demande (web/src/modules/panel/host.ts).
func (h *host) said(msg string) {
	what, arg, _ := strings.Cut(msg, ":")
	switch what {
	case "ready":
		h.isReady()
	case "close":
		h.collapse(true)
	case "off":
		back := h.focused()
		h.close()
		h.giveBack(back)
	case "voice-end": // la réponse a été lue : ne pas rester devant le jeu
		if h.state == stateVoice {
			h.close()
		}
	case "drag":
		// Comme si on tenait la barre de titre : Windows déplace la fenêtre lui-même.
		procReleaseCapture.Call()
		procPostMessage.Call(uintptr(h.hwnd), wmNcLButtonDwn, htCaption, 0)
	case "size":
		if n, err := strconv.Atoi(arg); err == nil && n >= 40 && n <= 4000 {
			h.height = int32(n)
			if h.state != stateClosed {
				h.layout()
			}
		}
	}
}

func (h *host) isReady() {
	h.stopTimer(timerSlow)
	if h.ready {
		h.tellPage()
		return
	}
	h.ready = true
	if h.want == "open" {
		h.want = ""
		h.open()
	} else if h.want == "voice" {
		h.want = ""
		h.voice()
	} else if h.state == stateClosed {
		h.close()
	}
}

func (h *host) open() {
	if h.state == stateOpen {
		h.foreground()
		return
	}
	if fg := windows.GetForegroundWindow(); fg != h.hwnd {
		h.prev = fg
	}
	if !h.ready {
		h.want = "open"
		return
	}
	h.stopTimer(timerIdle)
	h.shrun, h.focus = false, false
	at := h.prev
	if at == 0 {
		at = h.hwnd
	}
	mon, _, _ := procMonitorFromWindow.Call(uintptr(at), 2) // l'écran du jeu
	h.screen = windows.HWND(mon)
	h.set(stateOpen)
	h.look(false)
	_ = h.view.Show()
	h.layout()
	procShowWindow.Call(uintptr(h.hwnd), swShowNA)
	h.foreground()
	h.timer(timerGame, 700*time.Millisecond)
	h.timer(timerTop, 2*time.Second)
}

// voice affiche le panneau sans prendre la main : la personne parle en jouant.
func (h *host) voice() {
	if h.state != stateClosed {
		return
	}
	if !h.ready {
		if h.want == "" {
			h.want = "voice"
		}
		return
	}
	h.stopTimer(timerIdle)
	at := windows.GetForegroundWindow()
	if at == 0 {
		at = h.hwnd
	}
	mon, _, _ := procMonitorFromWindow.Call(uintptr(at), 2) // l'écran du jeu
	h.screen = windows.HWND(mon)
	h.look(true)
	_ = h.view.Show()
	h.set(stateVoice)
	h.layout()
	procShowWindow.Call(uintptr(h.hwnd), swShowNA)
	h.timer(timerTop, 2*time.Second)
}

// collapse referme le panneau : version discrète si on l'a choisie, sinon plus rien.
func (h *host) collapse(giveBack bool) {
	if !h.ready {
		h.want = ""
		return
	}
	if h.state != stateOpen {
		return
	}
	back := giveBack && h.focused()
	if h.s.Keep {
		h.set(stateKept)
		h.look(true)
	} else {
		h.close()
	}
	h.giveBack(back)
}

func (h *host) close() {
	h.set(stateClosed)
	procShowWindow.Call(uintptr(h.hwnd), swHide)
	h.stopTimer(timerTop)
	if h.view != nil && h.ready {
		_ = h.view.Hide() // la page se met en pause
		h.timer(timerIdle, idleAfter)
	}
}

func (h *host) focused() bool { return windows.GetForegroundWindow() == h.hwnd }

// giveBack rend la main au jeu, et le rouvre s'il s'était réduit.
func (h *host) giveBack(yes bool) {
	if !yes && !h.shrun {
		return
	}
	target := h.prev
	if ok, _, _ := procIsWindow.Call(uintptr(target)); target == 0 || ok == 0 {
		target = windows.GetShellWindow()
	} else if h.shrun {
		procShowWindow.Call(uintptr(target), swRestore)
	}
	procSetForeground.Call(uintptr(target))
	if h.shrun {
		h.shrun = false
		h.report()
	}
}

func (h *host) foreground() {
	procSetForeground.Call(uintptr(h.hwnd))
	if !h.focused() {
		// Windows ne laisse passer devant que le programme qui vient de recevoir une touche ou un
		// clic. Un mouvement de souris vide, envoyé par nous, suffit pour l'être.
		var input [40]byte
		procSendInput.Call(1, uintptr(unsafe.Pointer(&input[0])), unsafe.Sizeof(input))
		procSetForeground.Call(uintptr(h.hwnd))
	}
	h.focus = h.focused()
	if h.focus {
		h.view.Focus()
	}
}

func (h *host) set(state string) {
	if h.state == state {
		return
	}
	h.state = state
	h.report()
}

func (h *host) report() {
	min := h.shrun
	tell(event{State: h.state, Minimized: &min})
	h.tellPage()
}

func (h *host) tellPage() {
	if h.view != nil && h.ready {
		h.view.Eval(fmt.Sprintf("window.dispatchEvent(new CustomEvent('hune-panel',{detail:{state:%q,minimized:%t}}))", h.state, h.shrun))
	}
}

// look : discret (un peu transparent, les clics passent au travers) ou normal.
func (h *host) look(discreet bool) {
	style, alpha := uintptr(wsExTopmost|wsExToolWindow|wsExLayered), uintptr(255)
	if discreet {
		style, alpha = style|wsExTransparent|wsExNoActivate, keptAlpha
	}
	exStyle := -20 // GWL_EXSTYLE
	procSetWindowLong.Call(uintptr(h.hwnd), uintptr(exStyle), style)
	procSetLayered.Call(uintptr(h.hwnd), 0, alpha, 2) // LWA_ALPHA
}

// hide retire la fenêtre des captures d'écran : OBS et les spectateurs ne la voient pas.
func (h *host) hide(on bool) {
	v := uintptr(0)
	if on {
		v = excludeFromCapture
	}
	procSetAffinity.Call(uintptr(h.hwnd), v)
}

func (h *host) monitor() (screen area, scale float64) {
	mi := monitorInfo{Size: uint32(unsafe.Sizeof(monitorInfo{}))}
	if ok, _, _ := procGetMonitorInfo.Call(uintptr(h.screen), uintptr(unsafe.Pointer(&mi))); ok == 0 { // écran débranché
		mon, _, _ := procMonitorFromWindow.Call(uintptr(h.hwnd), 1)
		h.screen = windows.HWND(mon)
		procGetMonitorInfo.Call(mon, uintptr(unsafe.Pointer(&mi)))
	}
	dpiX, dpiY := uint32(96), uint32(96)
	if procGetDpiForMonitor.Find() == nil {
		procGetDpiForMonitor.Call(uintptr(h.screen), 0, uintptr(unsafe.Pointer(&dpiX)), uintptr(unsafe.Pointer(&dpiY)))
	}
	return mi.Monitor, float64(max(dpiX, 96)) / 96
}

// layout donne à la fenêtre la hauteur de son contenu, à sa place sur l'écran du jeu.
func (h *host) layout() {
	screen, scale := h.monitor()
	if c := h.view.GetController().GetICoreWebView2Controller3(); c != nil {
		_ = c.PutRasterizationScale(scale)
	}
	px := func(v int32) int32 { return int32(float64(v)*scale + 0.5) }
	w, ht, gap := px(width), px(h.height), px(margin)
	ht = min(ht, screen.Bottom-screen.Top-2*gap)
	left, top := place(screen, w, ht, gap, h.s.X, h.s.Y)
	procSetWindowPos.Call(uintptr(h.hwnd), hwndTopmost, uintptr(left), uintptr(top), uintptr(w), uintptr(ht), swpNoActivate)
}

// dropped : on vient de la glisser. Garder l'endroit, même sur un autre écran.
func (h *host) dropped() {
	var r area
	procGetWindowRect.Call(uintptr(h.hwnd), uintptr(unsafe.Pointer(&r)))
	mon, _, _ := procMonitorFromWindow.Call(uintptr(h.hwnd), 2)
	h.screen = windows.HWND(mon)
	screen, scale := h.monitor()
	h.s.X, h.s.Y = placeOf(screen, r.Right-r.Left, r.Bottom-r.Top, int32(margin*scale+0.5), r.Left, r.Top)
	tell(event{X: &h.s.X, Y: &h.s.Y})
	h.layout()
}
