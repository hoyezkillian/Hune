package trial

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

func write(t *testing.T, dir, name, text string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
}

func read(dir, name string) string {
	b, _ := os.ReadFile(filepath.Join(dir, name))
	return string(b)
}

func TestPrepareCopiesWithoutTouchingInstalled(t *testing.T) {
	from, to := t.TempDir(), filepath.Join(t.TempDir(), "hune-essai")
	write(t, from, "gaming.json", "v1")
	write(t, from, "token", "secret")
	for _, n := range notCopied {
		write(t, from, n, "x")
	}
	// Base encore ouverte : la ligne est dans le fichier -wal, pas dans le .db.
	db, err := sqlitedb.Open(filepath.Join(from, "history.db"), "CREATE TABLE IF NOT EXISTS t(a)")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("INSERT INTO t VALUES(42)"); err != nil {
		t.Fatal(err)
	}

	if err := prepare(from, to, "essai-1"); err != nil {
		t.Fatal(err)
	}
	if read(to, "gaming.json") != "v1" {
		t.Error("réglage non copié")
	}
	for _, n := range append([]string{"token"}, notCopied...) {
		if read(to, n) != "" {
			t.Errorf("%s ne doit pas être copié", n)
		}
	}
	copied, err := sqlitedb.Open(filepath.Join(to, "history.db"), "")
	if err != nil {
		t.Fatal(err)
	}
	var a int
	if err := copied.QueryRow("SELECT a FROM t").Scan(&a); err != nil || a != 42 {
		t.Errorf("historique : %d %v", a, err)
	}
	copied.Close()

	// Même essai rouvert : ce qui y a été changé reste. Nouvel essai : copie refaite.
	write(t, to, "gaming.json", "changé")
	if err := prepare(from, to, "essai-1"); err != nil || read(to, "gaming.json") != "changé" {
		t.Errorf("réouverture : %q %v", read(to, "gaming.json"), err)
	}
	if err := prepare(from, to, "essai-2"); err != nil || read(to, "gaming.json") != "v1" {
		t.Errorf("nouvel essai : %q %v", read(to, "gaming.json"), err)
	}
	if read(from, "gaming.json") != "v1" {
		t.Error("le Hune installé a changé")
	}
}

func TestPrepareRefusesSameFolder(t *testing.T) {
	d := t.TempDir()
	if prepare(d, d, "essai-1") == nil {
		t.Error("même dossier accepté")
	}
}

func TestPrepareWithoutInstalledHune(t *testing.T) {
	d := t.TempDir()
	if err := prepare(filepath.Join(d, "absent"), filepath.Join(d, "hune-essai"), "essai-1"); err != nil {
		t.Error(err)
	}
}
