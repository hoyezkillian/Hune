package home

import (
	"archive/zip"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func archives(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, e := range entries {
		out = append(out, e.Name())
	}
	return out
}

// Un disque débranché ou un dossier vidé ne doit pas faire disparaître les bonnes archives.
func TestBackupOfMissingFolderKeepsOldArchives(t *testing.T) {
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "Photos"), filepath.Join(dir, "backups")
	os.MkdirAll(src, 0o755)
	os.WriteFile(filepath.Join(src, "a.txt"), []byte("bonjour"), 0o644)
	j := Job{ID: "abc", Name: "Photos", Source: src, Destination: dst, Keep: 1}
	at := time.Date(2026, 12, 8, 10, 0, 0, 0, time.Local)
	good, _, _, err := RunJob(context.Background(), j, at)
	if err != nil {
		t.Fatal(err)
	}

	os.Remove(filepath.Join(src, "a.txt")) // dossier vidé
	if _, _, _, err := RunJob(context.Background(), j, at.Add(time.Hour)); err == nil {
		t.Error("une sauvegarde vide doit être un échec")
	}
	os.Remove(src) // dossier disparu
	if _, _, _, err := RunJob(context.Background(), j, at.Add(2*time.Hour)); err == nil {
		t.Error("un dossier absent doit être un échec")
	}
	if got := archives(t, dst); len(got) != 1 || got[0] != good {
		t.Fatalf("archives après deux échecs : %v, attendu %s", got, good)
	}
}

func TestBackupCleansUnfinishedAndFollowsLink(t *testing.T) {
	dir := t.TempDir()
	real, src, dst := filepath.Join(dir, "vrai"), filepath.Join(dir, "Lien"), filepath.Join(dir, "backups")
	os.MkdirAll(real, 0o755)
	os.MkdirAll(dst, 0o755)
	os.WriteFile(filepath.Join(real, "a.txt"), []byte("bonjour"), 0o644)
	if err := os.Symlink(real, src); err != nil {
		t.Skip("liens non permis sur ce système")
	}
	j := Job{ID: "abc", Name: "Lien", Source: src, Destination: dst, Keep: 3}
	stale := filepath.Join(dst, archivePrefix(j)+"20260101-000000.zip.part")
	os.WriteFile(stale, []byte("moitié"), 0o600)
	other := filepath.Join(dst, "autre.zip.part") // pas à nous
	os.WriteFile(other, nil, 0o600)
	name, _, _, err := RunJob(context.Background(), j, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(archives(t, dst), " "); got != "autre.zip.part "+name {
		t.Fatalf("fichiers : %s", got)
	}
	zr, err := zip.OpenReader(filepath.Join(dst, name))
	if err != nil {
		t.Fatal(err)
	}
	defer zr.Close()
	if len(zr.File) != 1 || zr.File[0].Name != "Lien/a.txt" {
		t.Fatalf("contenu : %v", zr.File)
	}
}

// L'archive rangée dans le dossier copié (par un lien) ne se copie pas elle-même.
func TestBackupNeverCopiesItself(t *testing.T) {
	src := t.TempDir()
	os.WriteFile(filepath.Join(src, "a.txt"), []byte("bonjour"), 0o644)
	f, err := os.Create(filepath.Join(src, "moi.zip.part"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	written, skipped, err := writeZip(context.Background(), f, src)
	if err != nil || written != 1 || skipped != 0 {
		t.Fatalf("%d copiés, %d ignorés, %v", written, skipped, err)
	}
}
