package live

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOBSShortcutSkipsUninstaller(t *testing.T) {
	root := t.TempDir()
	t.Setenv("ProgramData", root)
	t.Setenv("APPDATA", "")
	dir := filepath.Join(root, "Microsoft", "Windows", "Start Menu", "Programs", "OBS Studio")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if obsShortcut() != "" {
		t.Fatal("aucun raccourci attendu")
	}
	for _, n := range []string{"OBS Studio (64bit) - Uninstall.lnk", "OBS Studio (64bit).lnk", "Uninstall.lnk"} {
		_ = os.WriteFile(filepath.Join(dir, n), nil, 0o600)
	}
	if got := filepath.Base(obsShortcut()); got != "OBS Studio (64bit).lnk" {
		t.Fatal(got)
	}
}
