//go:build !windows

package toolbox

import (
	"image"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

const isWindows = false

func quiet(*exec.Cmd) {}

func downloadsDir() string {
	h, err := os.UserHomeDir()
	if err != nil {
		return os.TempDir()
	}
	for _, d := range []string{"Téléchargements", "Downloads"} { // Linux Mint en français, puis le reste
		if st, err := os.Stat(filepath.Join(h, d)); err == nil && st.IsDir() {
			return filepath.Join(h, d)
		}
	}
	return filepath.Join(h, "Downloads")
}

func reveal(path string) error {
	open := "xdg-open"
	if runtime.GOOS == "darwin" {
		open = "open"
	}
	cmd := exec.Command(open, filepath.Dir(path))
	if err := cmd.Start(); err != nil {
		return errNotHere
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

func copyToClipboard(string) error      { return errNotHere }
func copyImage(*image.NRGBA) error      { return errNotHere }
func grabScreen() (*image.NRGBA, error) { return nil, errNotHere }
func openSnip() error                   { return errNotHere }
