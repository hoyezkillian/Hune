//go:build windows

package toolbox

import (
	"encoding/binary"
	"errors"
	"image"
	"image/draw"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const isWindows = true

// quiet : pas de fenêtre noire, et priorité « inférieure à la normale » (un jeu ou OBS passe avant).
func quiet(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW | windows.BELOW_NORMAL_PRIORITY_CLASS}
}

func downloadsDir() string {
	if p, err := windows.KnownFolderPath(windows.FOLDERID_Downloads, 0); err == nil {
		return p
	}
	h, err := os.UserHomeDir()
	if err != nil {
		return os.TempDir()
	}
	return filepath.Join(h, "Downloads")
}

func explorer(cmdline string) error {
	dir, err := windows.GetWindowsDirectory()
	if err != nil {
		return err
	}
	exe := filepath.Join(dir, "explorer.exe")
	cmd := exec.Command(exe)
	// Ligne écrite à la main : l'Explorateur veut /select,"chemin", que Go mettrait entre guillemets.
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `"` + exe + `" ` + cmdline}
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

// reveal ouvre le dossier avec le fichier déjà sélectionné, prêt à être glissé.
func reveal(path string) error { return explorer(`/select,"` + path + `"`) }

// openSnip : le même outil que Windows + Maj + S.
func openSnip() error { return explorer("ms-screenclip:") }

var (
	user32               = windows.NewLazySystemDLL("user32.dll")
	gdi32                = windows.NewLazySystemDLL("gdi32.dll")
	kernel32             = windows.NewLazySystemDLL("kernel32.dll")
	procOpenClipboard    = user32.NewProc("OpenClipboard")
	procCloseClipboard   = user32.NewProc("CloseClipboard")
	procEmptyClipboard   = user32.NewProc("EmptyClipboard")
	procSetClipboardData = user32.NewProc("SetClipboardData")
	procGetDC            = user32.NewProc("GetDC")
	procReleaseDC        = user32.NewProc("ReleaseDC")
	procGetCursorPos     = user32.NewProc("GetCursorPos")
	procMonitorFromPoint = user32.NewProc("MonitorFromPoint")
	procGetMonitorInfo   = user32.NewProc("GetMonitorInfoW")
	procSetThreadDpi     = user32.NewProc("SetThreadDpiAwarenessContext")
	procCreateCompatDC   = gdi32.NewProc("CreateCompatibleDC")
	procCreateDIBSection = gdi32.NewProc("CreateDIBSection")
	procSelectObject     = gdi32.NewProc("SelectObject")
	procBitBlt           = gdi32.NewProc("BitBlt")
	procDeleteObject     = gdi32.NewProc("DeleteObject")
	procDeleteDC         = gdi32.NewProc("DeleteDC")
	procGlobalAlloc      = kernel32.NewProc("GlobalAlloc")
	procGlobalLock       = kernel32.NewProc("GlobalLock")
	procGlobalUnlock     = kernel32.NewProc("GlobalUnlock")
	procGlobalFree       = kernel32.NewProc("GlobalFree")
	procRtlMoveMemory    = kernel32.NewProc("RtlMoveMemory")
)

// ── Presse-papiers ───────────────────────────────────────────

const (
	cfDIB   = 8  // image, pour Paint, Word…
	cfHDrop = 15 // liste de fichiers, comme un Ctrl+C dans l'Explorateur
)

func setClipboard(format uintptr, data []byte) error {
	runtime.LockOSThread() // le presse-papiers appartient au fil qui l'a ouvert
	defer runtime.UnlockOSThread()
	opened := false
	for range 20 { // un autre programme peut l'occuper un court instant
		if r, _, _ := procOpenClipboard.Call(0); r != 0 {
			opened = true
			break
		}
		time.Sleep(25 * time.Millisecond)
	}
	if !opened {
		return errors.New("le presse-papiers est occupé par un autre programme, réessaie")
	}
	defer procCloseClipboard.Call()
	const moveable = 0x2
	h, _, err := procGlobalAlloc.Call(moveable, uintptr(len(data)))
	if h == 0 {
		return err
	}
	p, _, err := procGlobalLock.Call(h)
	if p == 0 {
		procGlobalFree.Call(h)
		return err
	}
	procRtlMoveMemory.Call(p, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)))
	runtime.KeepAlive(data)
	procGlobalUnlock.Call(h)
	procEmptyClipboard.Call()
	if r, _, err := procSetClipboardData.Call(format, h); r == 0 {
		procGlobalFree.Call(h)
		return err
	}
	return nil // la mémoire appartient maintenant à Windows
}

// dropFiles : structure DROPFILES (20 octets) suivie des chemins, chacun fini par un zéro, puis un dernier zéro.
func dropFiles(path string) ([]byte, error) {
	wide, err := windows.UTF16FromString(path)
	if err != nil {
		return nil, err
	}
	out := make([]byte, 20, 20+2*len(wide)+2)
	binary.LittleEndian.PutUint32(out[0:], 20) // début de la liste
	binary.LittleEndian.PutUint32(out[16:], 1) // chemins en Unicode
	for _, c := range append(wide, 0) {
		out = binary.LittleEndian.AppendUint16(out, c)
	}
	return out, nil
}

// copyToClipboard copie le fichier : il se colle dans Discord, un mail ou un dossier.
func copyToClipboard(path string) error {
	data, err := dropFiles(path)
	if err != nil {
		return err
	}
	return setClipboard(cfHDrop, data)
}

type bitmapInfoHeader struct {
	Size            uint32
	Width, Height   int32
	Planes, Bits    uint16
	Compression     uint32
	SizeImage       uint32
	XPels, YPels    int32
	Used, Important uint32
}

// copyImage copie l'image elle-même (24 bits, lignes de bas en haut, chacune arrondie à 4 octets).
func copyImage(img *image.NRGBA) error {
	w, h := img.Rect.Dx(), img.Rect.Dy()
	stride := (w*3 + 3) &^ 3
	data := make([]byte, 40+stride*h)
	binary.LittleEndian.PutUint32(data[0:], 40)
	binary.LittleEndian.PutUint32(data[4:], uint32(w))
	binary.LittleEndian.PutUint32(data[8:], uint32(h))
	binary.LittleEndian.PutUint16(data[12:], 1)
	binary.LittleEndian.PutUint16(data[14:], 24)
	for y := range h {
		src := img.Pix[y*img.Stride:]
		dst := data[40+(h-1-y)*stride:]
		for x := range w {
			dst[x*3], dst[x*3+1], dst[x*3+2] = src[x*4+2], src[x*4+1], src[x*4]
		}
	}
	return setClipboard(cfDIB, data)
}

// ── Capture d'écran ──────────────────────────────────────────

func grabScreen() (*image.NRGBA, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	// Sans ça, sur un écran agrandi à 125 % ou 150 %, Windows donnerait une image réduite et floue.
	if procSetThreadDpi.Find() == nil {
		old, _, _ := procSetThreadDpi.Call(^uintptr(3)) // PER_MONITOR_AWARE_V2 = -4
		defer procSetThreadDpi.Call(old)
	}
	var pt struct{ X, Y int32 }
	procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	const nearest = 2
	mon, _, _ := procMonitorFromPoint.Call(uintptr(uint32(pt.X))|uintptr(uint32(pt.Y))<<32, nearest) // POINT passé par valeur (64 bits)
	var info struct {
		size          uint32
		monitor, work windows.Rect
		flags         uint32
	}
	info.size = uint32(unsafe.Sizeof(info))
	if r, _, err := procGetMonitorInfo.Call(mon, uintptr(unsafe.Pointer(&info))); r == 0 {
		return nil, err
	}
	b := info.monitor
	w, h := int(b.Right-b.Left), int(b.Bottom-b.Top)
	if w <= 0 || h <= 0 {
		return nil, errors.New("aucun écran trouvé")
	}

	screen, _, err := procGetDC.Call(0)
	if screen == 0 {
		return nil, err
	}
	defer procReleaseDC.Call(0, screen)
	mem, _, err := procCreateCompatDC.Call(screen)
	if mem == 0 {
		return nil, err
	}
	defer procDeleteDC.Call(mem)
	head := bitmapInfoHeader{Size: 40, Width: int32(w), Height: -int32(h), Planes: 1, Bits: 32} // hauteur négative : de haut en bas
	var bits unsafe.Pointer
	bmp, _, err := procCreateDIBSection.Call(mem, uintptr(unsafe.Pointer(&head)), 0, uintptr(unsafe.Pointer(&bits)), 0, 0)
	if bmp == 0 || bits == nil {
		return nil, err
	}
	defer procDeleteObject.Call(bmp)
	old, _, _ := procSelectObject.Call(mem, bmp)
	defer procSelectObject.Call(mem, old)
	const srcCopy, captureBlt = 0x00CC0020, 0x40000000 // captureBlt : fenêtres transparentes comprises
	if r, _, err := procBitBlt.Call(mem, 0, 0, uintptr(w), uintptr(h), screen, uintptr(b.Left), uintptr(b.Top), srcCopy|captureBlt); r == 0 {
		return nil, errors.New("Windows a refusé la capture : " + strings.TrimSpace(err.Error()))
	}
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	draw.Draw(img, img.Rect, image.Black, image.Point{}, draw.Src)
	src := unsafe.Slice((*byte)(bits), w*h*4)
	for i := 0; i < len(src); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2] = src[i+2], src[i+1], src[i] // bleu, vert, rouge -> rouge, vert, bleu
	}
	return img, nil
}
