//go:build windows

package toolbox

import (
	"image"
	"image/color"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// powershell lit le presse-papiers comme le ferait un autre programme.
func powershell(t *testing.T, script string) string {
	t.Helper()
	out, err := exec.Command("powershell.exe", "-NoProfile", "-STA", "-Command", script).CombinedOutput()
	if err != nil {
		t.Fatalf("%v : %s", err, out)
	}
	return strings.TrimSpace(string(out))
}

func onlyCI(t *testing.T) {
	t.Helper()
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS=1 : ce test remplace ce qui est dans le presse-papiers")
	}
}

func TestClipboardFile(t *testing.T) {
	onlyCI(t)
	path := filepath.Join(t.TempDir(), "vidéo d’été (1).mp4")
	if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := copyToClipboard(path); err != nil {
		t.Fatal(err)
	}
	// Taille du fichier trouvé plutôt que son nom : la console de Windows abîme les accents.
	if got := powershell(t, "$f = @(Get-Clipboard -Format FileDropList); \"$($f.Count) $($f[0].Length) $($f[0].Extension)\""); got != "1 1 .mp4" {
		t.Errorf("collé : %q", got)
	}
}

func TestClipboardImage(t *testing.T) {
	onlyCI(t)
	img := image.NewNRGBA(image.Rect(0, 0, 5, 3)) // largeur impaire : les lignes sont complétées
	for i := range img.Pix {
		img.Pix[i] = 255
	}
	img.Set(4, 0, color.NRGBA{R: 200, G: 100, B: 50, A: 255})
	if err := copyImage(img); err != nil {
		t.Fatal(err)
	}
	if got := powershell(t, "Add-Type -AssemblyName System.Drawing; $i = [Drawing.Bitmap](Get-Clipboard -Format Image); $p = $i.GetPixel(4,0); \"$($i.Width)x$($i.Height) $($p.R) $($p.G) $($p.B)\""); got != "5x3 200 100 50" {
		t.Errorf("collé : %q", got)
	}
}

func TestGrabScreen(t *testing.T) {
	onlyCI(t)
	img, err := grabScreen()
	if err != nil {
		t.Fatal(err)
	}
	colors := map[color.NRGBA]bool{}
	for i := 0; i < len(img.Pix); i += 4 * 97 {
		colors[color.NRGBA{R: img.Pix[i], G: img.Pix[i+1], B: img.Pix[i+2], A: img.Pix[i+3]}] = true
	}
	t.Logf("%v, %d couleurs", img.Rect, len(colors))
	if img.Rect.Dx() < 640 || len(colors) < 2 {
		t.Error("capture vide")
	}
}

func TestDownloadsDir(t *testing.T) {
	if dir := downloadsDir(); !filepath.IsAbs(dir) {
		t.Errorf("dossier Téléchargements : %q", dir)
	}
}
