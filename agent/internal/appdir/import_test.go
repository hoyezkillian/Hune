package appdir

import (
	"os"
	"path/filepath"
	"testing"
)

func TestImportFrom(t *testing.T) {
	from, to := t.TempDir(), filepath.Join(t.TempDir(), "hune")
	write := func(dir, name, text string) {
		t.Helper()
		if err := os.MkdirAll(dir, 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	read := func(name string) string {
		b, err := os.ReadFile(filepath.Join(to, name))
		if err != nil {
			return "absent"
		}
		return string(b)
	}
	write(from, "modes.json", "mes modes")
	write(from, "token", "ancien")
	write(from, "auth.json", "mot de passe")
	write(filepath.Join(from, "tools"), "ffmpeg.exe", "gros")
	write(to, "token", "nouveau") // créé juste avant par le premier lancement
	if err := importFrom(from, to); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]string{"modes.json": "mes modes", "token": "nouveau", "auth.json": "absent", "tools/ffmpeg.exe": "absent"} {
		if got := read(name); got != want {
			t.Errorf("%s : %q, voulu %q", name, got, want)
		}
	}

	// Une seule fois : ce qui est changé ou effacé ensuite ne revient pas.
	if err := os.Remove(filepath.Join(to, "modes.json")); err != nil {
		t.Fatal(err)
	}
	if err := importFrom(from, to); err != nil || read("modes.json") != "absent" {
		t.Errorf("repris une deuxième fois : %v", err)
	}
	// Aucun autre Hune sur ce PC : rien à reprendre, et pas d'erreur.
	if err := importFrom(filepath.Join(from, "nulle-part"), filepath.Join(t.TempDir(), "hune")); err != nil {
		t.Error(err)
	}
}
