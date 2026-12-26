package notices

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	procIsVisible  = user32.NewProc("IsWindowVisible")
	procGetLong    = user32.NewProc("GetWindowLongPtrW")
	procWindowRect = user32.NewProc("GetWindowRect")
	procSend       = user32.NewProc("PostMessageW")
	procIsWindow   = user32.NewProc("IsWindow")
)

// Une vraie carte sur un vrai Windows : visible, au premier plan, sans prendre la main.
func TestRealCard(t *testing.T) {
	windowsSeen := make(chan uintptr, 2)
	opened = func(h uintptr) { windowsSeen <- h }
	before, _, _ := procGetForeground.Call()
	showCard("Rappel", "Lancer le live", false)
	showCard("Rappel", "Un texte assez long pour passer sur plusieurs lignes, afin de vérifier que la carte grandit et que la fin est coupée proprement quand il y a vraiment beaucoup trop de choses à lire pendant une partie en cours.", false)
	var heights []int32
	for range 2 {
		var h uintptr
		select {
		case h = <-windowsSeen:
		case <-time.After(5 * time.Second):
			t.Fatal("aucune carte")
		}
		if v, _, _ := procIsVisible.Call(h); v == 0 {
			t.Error("carte invisible")
		}
		if ex, _, _ := procGetLong.Call(h, ^uintptr(19)); ex&0x08000028 != 0x08000028 {
			t.Errorf("styles : %x", ex)
		}
		if now, _, _ := procGetForeground.Call(); now == h || before != 0 && now != before {
			t.Error("la carte a pris la main")
		}
		var r rect
		procWindowRect.Call(h, uintptr(unsafe.Pointer(&r)))
		if r.Right-r.Left < 300 || r.Bottom-r.Top < 60 {
			t.Errorf("taille : %+v", r)
		}
		heights = append(heights, r.Bottom-r.Top)
		if dir := os.Getenv("HUNE_CARD_SHOTS"); dir != "" {
			procSetAffinity.Call(h, 0) // d'habitude absente des captures
			time.Sleep(700 * time.Millisecond)
			shoot(t, r, filepath.Join(dir, "carte-"+strconv.Itoa(len(heights))+".png"))
		}
		procSend.Call(h, wmTimer, timerEnd, 0)
		for i := 0; i < 50; i++ {
			if v, _, _ := procIsWindow.Call(h); v == 0 {
				break
			}
			time.Sleep(50 * time.Millisecond)
		}
		if v, _, _ := procIsWindow.Call(h); v != 0 {
			t.Error("la carte reste affichée")
		}
	}
	if heights[1] <= heights[0] {
		t.Errorf("un long texte prend plus de place : %v", heights)
	}
}

func TestFullScreenAnswers(t *testing.T) {
	_ = fullScreen()
	_ = windows.GetLastError()
}

// shoot photographie la carte, avec un peu de l'écran autour, pour la regarder après les essais.
func shoot(t *testing.T, r rect, path string) {
	t.Helper()
	create, blt, pixels, compat := gdi32.NewProc("CreateCompatibleBitmap"), gdi32.NewProc("BitBlt"), gdi32.NewProc("GetDIBits"), gdi32.NewProc("CreateCompatibleDC")
	r = rect{r.Left - 40, r.Top - 40, r.Right + 16, r.Bottom + 16}
	w, h := int(r.Right-r.Left), int(r.Bottom-r.Top)
	screen, _, _ := procGetDC.Call(0)
	defer procReleaseDC.Call(0, screen)
	dc, _, _ := compat.Call(screen)
	bmp, _, _ := create.Call(screen, uintptr(w), uintptr(h))
	old, _, _ := procSelectObject.Call(dc, bmp)
	blt.Call(dc, 0, 0, uintptr(w), uintptr(h), screen, uintptr(r.Left), uintptr(r.Top), 0x40CC0020)
	procSelectObject.Call(dc, old)
	head := struct {
		Size          uint32
		Width, Height int32
		Planes, Bits  uint16
		Rest          [6]uint32
	}{Size: 40, Width: int32(w), Height: -int32(h), Planes: 1, Bits: 32}
	data := make([]byte, w*h*4)
	if n, _, _ := pixels.Call(dc, bmp, 0, uintptr(h), uintptr(unsafe.Pointer(&data[0])), uintptr(unsafe.Pointer(&head)), 0); n == 0 {
		t.Fatal("capture impossible")
	}
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < w*h; i++ {
		img.Set(i%w, i/w, color.RGBA{data[4*i+2], data[4*i+1], data[4*i], 255})
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatal(err)
	}
}
