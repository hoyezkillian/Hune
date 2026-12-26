package safefile

import (
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestWriteReplacesAndLeavesNothingBehind(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a.json")
	var wg sync.WaitGroup
	for _, s := range []string{"un", "deux", "trois", "quatre"} {
		wg.Go(func() {
			if err := Write(path, []byte(s), 0o600); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if err := Write(path, []byte("fin"), 0o600); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(path); string(b) != "fin" {
		t.Fatalf("contenu : %q", b)
	}
	if list, _ := os.ReadDir(dir); len(list) != 1 {
		t.Fatalf("fichiers restants : %v", list)
	}
}

func TestWriteKeepsOldFileOnFailure(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "a.json")
	if err := Write(path, []byte("ancien"), 0o600); err != nil {
		t.Fatal(err)
	}
	// Un dossier occupe la place du fichier provisoire : l'écriture échoue avant l'échange.
	if err := os.MkdirAll(filepath.Join(path+Suffix, "x"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := Write(path, []byte("nouveau"), 0o600); err == nil {
		t.Fatal("l'écriture aurait dû échouer")
	}
	if b, _ := os.ReadFile(path); string(b) != "ancien" {
		t.Fatalf("ancien réglage perdu : %q", b)
	}
}
