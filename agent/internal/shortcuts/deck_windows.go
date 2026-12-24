package shortcuts

import (
	"os"
	"os/exec"
	"path/filepath"

	"golang.org/x/sys/windows/registry"
)

// deckApp : le logiciel d'Elgato s'inscrit dans Windows pour ouvrir les .streamDeckPlugin.
func deckApp() bool {
	k, err := registry.OpenKey(registry.CLASSES_ROOT, ".streamDeckPlugin", registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	k.Close()
	return true
}

// openPlugin passe par l'Explorateur : le logiciel Stream Deck s'ouvre sans les droits
// administrateur, même si Hune les a.
func openPlugin(path string) error {
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), path)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
