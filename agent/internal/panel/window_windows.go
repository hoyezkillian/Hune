package panel

// La fenêtre du panneau, dans son propre programme (hune -panel). Une simple fenêtre Windows
// « toujours au premier plan » avec la page de Hune dedans (WebView2, le moteur d'Edge fourni
// avec Windows). Elle ne touche pas au jeu : rien n'est ajouté dedans ni lu dans sa mémoire.

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"math"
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
	procGetClientRect     = user32.NewProc("GetClientRect")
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
	procAllowForeground   = user32.NewProc("AllowSetForegroundWindow")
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
	wmMinMax       = 0x0024
	wmNcCalcSize   = 0x0083
	wmTimer        = 0x0113
	wmNcLButtonDwn = 0x00A1
	wmExitSizeMove = 0x0232
	wmOrders       = 0x8000 + 1 // WM_APP + 1 : Hune a demandé quelque chose
	wmBye          = 0x8000 + 2

	wsPopup         = 0x80000000
	wsClipChildren  = 0x02000000
	wsThickFrame    = 0x00040000 // Windows n'agrandit à la souris qu'une fenêtre qui l'a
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

	pageAfter = 6 * time.Second // au-delà, la page est rechargée une fois, puis on abandonne

	idleAfter = 5 * time.Minute // fermé depuis ce temps : le programme rend sa mémoire
)

// edges : les bords et les coins qu'on peut tirer, et leur nom pour Windows (HTLEFT…).
var edges = map[string]uintptr{"w": 10, "e": 11, "n": 12, "nw": 13, "ne": 14, "s": 15, "sw": 16, "se": 17}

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
	page  *edge.ICoreWebView2
	url   string
	s     Settings
	side  bool // la fenêtre du chat seul
	state string
	ready bool // la page est chargée
	// shown : la page a dessiné son contenu, on peut la voir. Avant, la fenêtre est là mais
	// complètement transparente : jamais de carré vide devant un jeu.
	shown  bool
	reload bool // la page a déjà été rechargée depuis la dernière ouverture réussie
	want   string
	prev   windows.HWND // la fenêtre à qui rendre la main : le jeu
	shrun  bool         // le jeu s'est réduit quand on a ouvert le panneau
	focus  bool         // le panneau a bien pris la main
	// Écran où le panneau s'affiche, et hauteur demandée par la page
	screen windows.HWND
	height int32
	// fill : la page remplit la fenêtre, à la hauteur choisie en tirant les bords. Sinon, c'est la
	// fenêtre qui prend la hauteur de la page.
	fill   bool
	sizing string // le bord tenu à la souris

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
	tell(event{Error: "Le panneau n’a pas pu s’afficher. Réessaie, ou redémarre ton PC si ça continue.", Note: err.Error()})
	os.Exit(1)
}

// note garde une trace d'un ennui sans gravité (panel.log, en anglais) : le panneau, lui, continue.
func note(what string, err error) {
	if err != nil {
		tell(event{Note: what + " : " + err.Error()})
	}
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
	} else {
		tell(event{Note: "WebView2 " + v})
	}
	if procSetDpiContext.Find() == nil {
		procSetDpiContext.Call(^uintptr(3)) // vrais pixels sur chaque écran (PER_MONITOR_AWARE_V2 = -4)
	}
	win = &host{s: cfg.Settings, side: cfg.Side, state: stateClosed, height: 420, url: cfg.URL}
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
	class0 := "HunePanel"
	if h.side {
		class0 = "HunePanelChat"
	}
	name, _ := windows.UTF16PtrFromString(class0)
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
	still := uint32(1) // DWMWA_TRANSITIONS_FORCEDISABLED : ni zoom ni rétrécissement devant le jeu
	procDwmSetAttribute.Call(hwnd, 3, uintptr(unsafe.Pointer(&still)), 4)
	h.look()
	h.hide(h.s.Hidden)
	return nil
}

func (h *host) browse(cfg setup) {
	v := edge.NewChromium()
	v.DataPath = cfg.DataDir
	if windows.GetCurrentProcessToken().IsElevated() {
		v.DataPath += "-admin" // un même dossier ne sert pas à la fois avec et sans droits admin
	}
	// La fenêtre est toujours devant : inutile que la page devine si on la voit.
	v.AdditionalBrowserArgs = []string{"--disable-features=CalculateNativeWinOcclusion"}
	// Attention : la bibliothèque arrête le programme après cet appel. Pendant la vie du
	// panneau, on passe donc par focusPage, resize et run, qui notent l'erreur et continuent.
	v.SetErrorCallback(die)
	v.MessageCallback = func(msg string, _ *edge.ICoreWebView2, _ *edge.ICoreWebView2WebMessageReceivedEventArgs) { h.said(msg) }
	v.ProcessFailedCallback = func(_ *edge.ICoreWebView2, a *edge.ICoreWebView2ProcessFailedEventArgs) { h.failed(a) }
	v.Embed(uintptr(h.hwnd)) // traite les messages en attendant : des ordres peuvent arriver pendant ce temps
	page, err := v.GetController().GetCoreWebView2()
	if err != nil {
		die(err)
	}
	h.view, h.page = v, page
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
	h.timer(timerSlow, pageAfter)
}

// failed : un des programmes de WebView2 s'est arrêté. Il relance lui-même presque tous les siens,
// par exemple celui de la carte graphique quand un jeu change d'écran : rien à faire.
func (h *host) failed(a *edge.ICoreWebView2ProcessFailedEventArgs) {
	kind, err := a.GetProcessFailedKind()
	if err != nil {
		note("WebView2", err)
		return
	}
	tell(event{Note: fmt.Sprintf("WebView2 process stopped, kind %d", kind)})
	switch kind {
	case edge.COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED:
		die(fmt.Errorf("WebView2 browser stopped"))
	case edge.COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED:
		h.again("page process stopped")
	}
}

// again recharge la page, une fois ; ensuite, mieux vaut une fenêtre neuve.
func (h *host) again(why string) {
	if h.reload {
		die(fmt.Errorf("%s", why))
	}
	tell(event{Note: why + ", reloading"})
	h.reload, h.ready, h.shown = true, false, false
	h.look()
	if h.state != stateClosed {
		h.want = h.state
	}
	note("reload", h.page.Navigate(h.url))
	h.timer(timerSlow, pageAfter)
}

func (h *host) focusPage() {
	note("focus", h.view.GetController().MoveFocus(edge.COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC))
}

func (h *host) resize() {
	var r edge.Rect
	procGetClientRect.Call(uintptr(h.hwnd), uintptr(unsafe.Pointer(&r)))
	note("size", h.view.GetController().PutBounds(r))
}

func (h *host) run(script string) {
	if err := h.page.ExecuteScript(script, nil); err != nil && !errors.Is(err, windows.ERROR_IO_PENDING) {
		note("page", err)
	}
}

// scale donne à la page l'échelle de l'écran. Celle de la bibliothèque (v1.0.23) envoie l'adresse
// du nombre à la place du nombre : la page peut devenir minuscule, ou s'arrêter.
func (h *host) scale(v float64) {
	c := h.view.GetController().GetICoreWebView2Controller3()
	if c == nil {
		return
	}
	defer c.Vtbl.Release.Call(uintptr(unsafe.Pointer(c)))
	if hr, _, _ := c.Vtbl.PutRasterizationScale.Call(uintptr(unsafe.Pointer(c)), uintptr(math.Float64bits(v))); int32(hr) < 0 {
		note("scale", windows.Errno(hr))
	}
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
			h.resize()
		}
	case wmNcCalcSize: // jamais de cadre Windows autour, même pendant qu'on l'agrandit
	case wmMinMax:
		h.smallest(*(**[5]point)(unsafe.Pointer(&lparam)))
	case wmMove:
		if h.view != nil {
			_ = h.view.NotifyParentWindowPositionChanged()
		}
	case wmExitSizeMove:
		h.dropped()
	case wmActivate:
		if wparam&0xffff == 0 {
			if h.state == stateOpen && h.shown && h.focus {
				h.timer(timerLeave, 150*time.Millisecond) // peut-être un simple aller-retour
			}
		} else if h.view != nil && h.clickable() && h.shown {
			h.focus = true
			h.focusPage()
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
		if !h.ready || h.state != stateClosed && !h.shown {
			h.again("page did not draw")
		}
	}
}

func (h *host) obey() {
	h.mu.Lock()
	list := h.orders
	h.orders = nil
	h.mu.Unlock()
	for _, o := range list {
		if o.Settings != nil {
			if o.Boxes {
				h.s = *o.Settings
			} else {
				h.s = h.s.keepBoxes(*o.Settings) // la fenêtre sait mieux où elle est
			}
			h.hide(h.s.Hidden)
			h.look()
			if h.state == stateKept && !h.keeps() {
				h.close()
			} else if o.Boxes && h.state != stateClosed {
				h.tellPage()
				h.layout()
			}
		}
		switch o.Do {
		case "toggle":
			if h.clickable() || !h.ready && h.want == "open" {
				h.collapse(true)
			} else {
				h.open()
			}
		case "open":
			h.open()
		case "arrange":
			h.arrange()
		case "keep":
			h.keep()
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
	case "drawn":
		if arg == h.state && !h.shown {
			h.reveal()
		}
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
	case "leave": // Hune va s'ouvrir en grand : ne pas lui reprendre la main
		h.shrun = false
		procAllowForeground.Call(0xffffffff) // ASFW_ANY : à n'importe quel programme
	case "gone":
		h.collapse(false)
	case "drag":
		// Comme si on tenait la barre de titre : Windows déplace la fenêtre lui-même.
		procReleaseCapture.Call()
		procPostMessage.Call(uintptr(h.hwnd), wmNcLButtonDwn, htCaption, 0)
	case "edge":
		if ht := edges[arg]; ht != 0 && h.clickable() {
			h.pull(arg, ht)
		}
	case "size":
		if n, err := strconv.Atoi(arg); err == nil && n >= 40 && n <= maxSize {
			h.height, h.fill = int32(n), false
			if h.state != stateClosed && h.sizing == "" {
				h.layout()
			}
		}
	case "fill":
		h.fill = true
		if h.state != stateClosed && h.sizing == "" {
			h.layout()
		}
	}
}

func (h *host) isReady() {
	if h.ready { // la page se répète : elle a peut-être manqué l'état
		h.tellPage()
		return
	}
	h.stopTimer(timerSlow)
	h.ready = true
	want := h.want
	h.want = ""
	if want == "" {
		h.close()
		return
	}
	h.state = stateClosed
	switch want {
	case stateOpen:
		h.open()
	case stateVoice:
		h.voice()
	case stateArrange:
		h.arrange()
	case stateKept: // elle s'est arrêtée pendant qu'on jouait
		h.prepare(stateKept, h.prev)
	}
}

func (h *host) open() {
	if h.state == stateOpen {
		if h.shown {
			h.foreground()
		}
		return
	}
	if fg := windows.GetForegroundWindow(); fg != h.hwnd {
		h.prev = fg
	}
	if !h.ready {
		h.want = stateOpen
		return
	}
	h.shrun, h.focus = false, false
	h.prepare(stateOpen, h.prev)
}

// clickable : la souris est pour le panneau, pas pour le jeu.
func (h *host) clickable() bool { return h.state == stateOpen || h.state == stateArrange }

// keeps : il reste quelque chose à l'écran quand on referme le panneau.
func (h *host) keeps() bool { return h.side || h.s.Keep && !h.s.empty() }

// arrange montre la version discrète, à déplacer et à agrandir à la souris.
func (h *host) arrange() {
	if h.state == stateArrange {
		return
	}
	if fg := windows.GetForegroundWindow(); !h.clickable() && fg != h.hwnd {
		h.prev = fg
	}
	if !h.ready {
		h.want = stateArrange
		return
	}
	h.focus = false
	h.prepare(stateArrange, h.prev)
}

// keep range le panneau en version discrète, ou la montre s'il est fermé.
func (h *host) keep() {
	if h.clickable() {
		h.collapse(true)
		return
	}
	if h.state == stateKept || !h.keeps() {
		return
	}
	if h.prev == 0 {
		h.prev = windows.GetForegroundWindow()
	}
	if !h.ready {
		h.want = stateKept
		return
	}
	h.prepare(stateKept, h.prev)
}

// voice affiche le panneau sans prendre la main : la personne parle en jouant.
func (h *host) voice() {
	if h.state != stateClosed {
		return
	}
	if !h.ready {
		if h.want == "" {
			h.want = stateVoice
		}
		return
	}
	h.prepare(stateVoice, windows.GetForegroundWindow())
}

// prepare installe la fenêtre sur l'écran de at et demande son contenu à la page. On ne la voit
// qu'à l'appel de reveal, quand la page l'a dessiné.
func (h *host) prepare(state string, at windows.HWND) {
	h.stopTimer(timerIdle)
	if at == 0 {
		at = h.hwnd
	}
	mon, _, _ := procMonitorFromWindow.Call(uintptr(at), 2) // l'écran du jeu
	h.screen = windows.HWND(mon)
	h.loose()
	h.state = state
	h.fill = h.box().H > 0
	if h.shown { // déjà à l'écran en version discrète
		h.tellPage()
		h.reveal()
		return
	}
	h.look()
	note("show", h.view.Show()) // avant de lui parler : une page cachée ne dessine rien
	h.layout()
	procShowWindow.Call(uintptr(h.hwnd), swShowNA)
	h.tellPage()
	h.timer(timerSlow, pageAfter)
}

// reveal montre enfin le panneau.
func (h *host) reveal() {
	h.stopTimer(timerSlow)
	h.shown, h.reload = true, false
	h.look()
	h.layout()
	h.timer(timerTop, 2*time.Second)
	if h.state == stateOpen {
		h.foreground()
		h.timer(timerGame, 700*time.Millisecond)
	} else if h.state == stateArrange && !h.side {
		h.foreground()
	}
	h.tellHune() // la page, elle, le sait déjà
}

// collapse referme le panneau : version discrète si on l'a choisie, sinon plus rien.
func (h *host) collapse(giveBack bool) {
	if !h.ready {
		h.want = ""
		return
	}
	if !h.clickable() {
		return
	}
	if !h.shown { // rappuyé avant de l'avoir vu
		h.close()
		return
	}
	h.loose()
	// En plaçant la vignette, la souris était peut-être sur celle du chat : le jeu reprend la main
	// de toute façon.
	back := giveBack && !h.side && (h.focused() || h.state == stateArrange)
	if h.keeps() {
		h.state = stateKept
		h.fill = h.box().H > 0
		h.look()
		h.report()
		h.layout()
	} else {
		h.close()
	}
	if !h.side {
		h.giveBack(back)
	}
}

func (h *host) close() {
	was := h.state
	h.state, h.shown = stateClosed, false
	h.look()
	if was != stateClosed {
		h.report()
	}
	procShowWindow.Call(uintptr(h.hwnd), swHide)
	h.stopTimer(timerTop)
	if h.ready {
		h.stopTimer(timerSlow)
	}
	if h.view != nil && h.ready {
		note("hide", h.view.Hide())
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
	bring(target)
	if h.shrun {
		h.shrun = false
		h.report()
	}
}

// bring donne la main à une fenêtre.
func bring(w windows.HWND) {
	procSetForeground.Call(uintptr(w))
	if windows.GetForegroundWindow() != w {
		// Windows ne laisse passer devant que le programme qui vient de recevoir une touche ou un
		// clic. Un mouvement de souris vide, envoyé par nous, suffit pour l'être.
		var input [40]byte
		procSendInput.Call(1, uintptr(unsafe.Pointer(&input[0])), unsafe.Sizeof(input))
		procSetForeground.Call(uintptr(w))
	}
}

func (h *host) foreground() {
	bring(h.hwnd)
	h.focus = h.focused()
	if h.focus {
		h.focusPage()
	}
}

func (h *host) report() {
	h.tellHune()
	h.tellPage()
}

func (h *host) tellHune() {
	min := h.shrun
	tell(event{State: h.state, Minimized: &min})
}

func (h *host) tellPage() {
	if h.view != nil && h.ready {
		h.run(fmt.Sprintf("window.dispatchEvent(new CustomEvent('hune-panel',{detail:{state:%q,minimized:%t,sized:%t}}))", h.state, h.shrun, h.box().H > 0))
	}
}

// box : la place et la taille de la forme affichée. Une phrase au micro garde la hauteur de son texte.
func (h *host) box() Box {
	b := h.s.box(h.side, h.state == stateOpen)
	if h.state == stateVoice {
		b.H = 0
	}
	return b
}

// look : normal quand on clique dedans ; discret (un peu transparent, les clics passent au travers)
// pendant qu'on joue ; invisible tant que la page n'est pas dessinée.
func (h *host) look() {
	style, alpha := uintptr(wsExTopmost|wsExToolWindow|wsExLayered), uintptr(h.s.Opacity*255/100)
	if !h.clickable() || !h.shown {
		style |= wsExTransparent | wsExNoActivate
	}
	if !h.shown {
		alpha = 0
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

// layout donne à la fenêtre sa taille, à sa place sur l'écran du jeu.
func (h *host) layout() {
	screen, scale := h.monitor()
	h.scale(scale)
	px := func(v int) int32 { return int32(float64(v)*scale + 0.5) }
	b := h.box()
	w, ht, gap := px(b.W), px(int(h.height)), px(margin)
	if h.fill && b.H > 0 {
		ht = px(b.H)
	}
	w, ht = min(w, screen.Right-screen.Left-2*gap), min(ht, screen.Bottom-screen.Top-2*gap)
	left, top := place(screen, w, ht, gap, b.X, b.Y)
	procSetWindowPos.Call(uintptr(h.hwnd), hwndTopmost, uintptr(left), uintptr(top), uintptr(w), uintptr(ht), swpNoActivate)
}

// pull : on tire un bord ou un coin. Windows agrandit la fenêtre lui-même, comme n'importe laquelle.
func (h *host) pull(edge string, ht uintptr) {
	h.sizing = edge
	if strings.ContainsAny(edge, "ns") && h.box().H == 0 {
		// La hauteur suivait le contenu : à partir de maintenant, c'est lui qui remplit la fenêtre.
		_, scale := h.monitor()
		var r area
		procGetWindowRect.Call(uintptr(h.hwnd), uintptr(unsafe.Pointer(&r)))
		b := h.box()
		b.H = int(float64(r.Bottom-r.Top)/scale + 0.5)
		h.s.put(h.side, spot{Open: h.state == stateOpen, Box: b})
		h.tellPage()
	}
	h.frame(wsThickFrame)
	procReleaseCapture.Call()
	procPostMessage.Call(uintptr(h.hwnd), wmNcLButtonDwn, ht, 0)
}

// loose : un simple clic sur un bord ne prévient pas toujours de sa fin.
func (h *host) loose() {
	if h.sizing != "" {
		h.sizing = ""
		h.frame(0)
	}
}

func (h *host) frame(extra uintptr) {
	style := -16 // GWL_STYLE
	visible := uintptr(0)
	if windows.IsWindowVisible(h.hwnd) {
		visible = 0x10000000
	}
	procSetWindowLong.Call(uintptr(h.hwnd), uintptr(style), wsPopup|wsClipChildren|visible|extra)
}

// smallest : en dessous, on ne lit plus rien. mm est le MINMAXINFO de Windows.
func (h *host) smallest(mm *[5]point) {
	_, scale := h.monitor()
	w := minKeptW
	if h.state == stateOpen {
		w = minOpenW
	}
	mm[3] = point{int32(float64(w) * scale), int32(40 * scale)}
}

// dropped : on vient de la glisser ou de l'agrandir. Garder l'endroit, même sur un autre écran.
func (h *host) dropped() {
	var r area
	procGetWindowRect.Call(uintptr(h.hwnd), uintptr(unsafe.Pointer(&r)))
	mon, _, _ := procMonitorFromWindow.Call(uintptr(h.hwnd), 2)
	h.screen = windows.HWND(mon)
	screen, scale := h.monitor()
	b := h.box()
	b.X, b.Y = placeOf(screen, r.Right-r.Left, r.Bottom-r.Top, int32(margin*scale+0.5), r.Left, r.Top)
	if h.sizing != "" {
		h.frame(0)
		if strings.ContainsAny(h.sizing, "we") {
			b.W = int(float64(r.Right-r.Left)/scale + 0.5)
		}
		if strings.ContainsAny(h.sizing, "ns") {
			b.H = 0 // rien à étirer : la hauteur reste celle du contenu
			if h.fill {
				b.H = int(float64(r.Bottom-r.Top)/scale + 0.5)
			}
		}
		h.sizing = ""
	}
	at := spot{Open: h.state == stateOpen, Box: b}
	h.s.put(h.side, at)
	h.s = h.s.clean()
	tell(event{Place: &at})
	h.tellPage()
	h.layout()
}
