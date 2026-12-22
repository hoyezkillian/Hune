package care

import (
	"io/fs"
	"os"
	"path/filepath"
	"time"
)

// CleanInput : les choix de l'utilisateur. IDs vient de la dernière recherche, jamais de chemin.
type CleanInput struct {
	Temp bool     `json:"temp"`
	IDs  []string `json:"ids"`
}

// CleanResult : ce qui a vraiment été fait.
type CleanResult struct {
	FreedBytes   int64 `json:"freedBytes"`   // place rendue tout de suite (fichiers temporaires)
	TrashedBytes int64 `json:"trashedBytes"` // mis à la corbeille : place rendue quand on la vide
	TrashedCount int   `json:"trashedCount"`
	Skipped      int   `json:"skipped"` // laissés en place : ouverts, modifiés depuis, ou dernier exemplaire
}

func (m *Module) clean(in CleanInput) (CleanResult, error) {
	m.mu.Lock()
	if m.cleaning || m.scan.State == "running" {
		m.mu.Unlock()
		return CleanResult{}, errBusy
	}
	m.cleaning = true
	scan := m.scan
	m.mu.Unlock()

	var res CleanResult
	gone := map[string]bool{}
	defer func() {
		m.mu.Lock()
		m.cleaning = false
		m.scan = without(scan, gone, in.Temp)
		m.mu.Unlock()
	}()

	if in.Temp {
		now := time.Now()
		for _, dir := range m.dirs().temp {
			freed, skipped := cleanTemp(dir, now)
			res.FreedBytes += freed
			res.Skipped += skipped
		}
	}

	want := map[string]bool{}
	for _, id := range in.IDs {
		want[id] = true
	}
	drop := func(it Item) {
		if !unchanged(it) || trash(it.path) != nil {
			res.Skipped++
			return
		}
		gone[it.ID] = true
		res.TrashedBytes += it.Bytes
		res.TrashedCount++
	}
	// Téléchargements d'abord : la vérification « reste-t-il un exemplaire ? » des doublons en tient compte.
	for _, it := range scan.Downloads {
		if want[it.ID] {
			drop(it)
		}
	}
	for _, g := range scan.Duplicates {
		for _, it := range g.Files {
			if !want[it.ID] {
				continue
			}
			if !otherCopy(g, it.ID) {
				res.Skipped++
				continue
			}
			drop(it)
		}
	}
	return res, nil
}

// unchanged : même taille et même date qu'au moment de la recherche.
func unchanged(it Item) bool {
	if it.Dir {
		s, ok := measure(it.path)
		return ok && !s.other && s.bytes == it.Bytes && s.newest.Equal(it.Date)
	}
	info, err := os.Lstat(it.path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != it.Bytes {
		return false
	}
	return info.ModTime().Equal(it.Date) || fileDate(info).Equal(it.Date)
}

func otherCopy(g Group, id string) bool {
	for _, f := range g.Files {
		if f.ID != id && unchanged(f) {
			return true
		}
	}
	return false
}

// without retire du résultat ce qui vient d'être supprimé, sans refaire toute la recherche.
func without(s Scan, gone map[string]bool, temp bool) Scan {
	if temp {
		s.Temp = TempInfo{}
	}
	keep := func(list []Item) []Item {
		out := []Item{}
		for _, it := range list {
			if !gone[it.ID] {
				out = append(out, it)
			}
		}
		return out
	}
	s.Downloads = keep(s.Downloads)
	groups := []Group{}
	for _, g := range s.Duplicates {
		g.Files = keep(g.Files)
		if len(g.Files) > 1 {
			groups = append(groups, g)
		}
	}
	s.Duplicates = groups
	return s
}

// cleanTemp vide les vieux éléments d'un dossier temporaire. os.Root garantit qu'on ne
// sort jamais du dossier, même si un lien y a été glissé (Hune peut tourner en administrateur).
func cleanTemp(dir string, now time.Time) (freed int64, skipped int) {
	entries := oldTemp(dir, now)
	if len(entries) == 0 {
		return 0, 0
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return 0, len(entries)
	}
	defer root.Close()
	for _, e := range entries {
		var folders []string
		_ = filepath.WalkDir(filepath.Join(dir, e.name), func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			rel, err := filepath.Rel(dir, p)
			if err != nil {
				return nil
			}
			if d.IsDir() {
				folders = append(folders, rel)
				return nil
			}
			info, err := d.Info()
			if err != nil {
				return nil
			}
			if root.Remove(rel) != nil {
				skipped++ // encore ouvert par un programme
				return nil
			}
			freed += info.Size()
			return nil
		})
		for i := len(folders) - 1; i >= 0; i-- { // du plus profond au plus haut ; un dossier non vide reste
			_ = root.Remove(folders[i])
		}
	}
	return freed, skipped
}
