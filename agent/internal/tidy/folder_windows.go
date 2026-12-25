package tidy

import (
	"os"
	"os/exec"
	"path/filepath"
)

// openFolder montre le dossier dans l'Explorateur.
func openFolder(dir string) error {
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), dir)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
