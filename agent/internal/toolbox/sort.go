package toolbox

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Ranger les téléchargements : les fichiers posés en vrac dans Téléchargements vont dans des
// sous-dossiers (Images, Vidéos…). Rien n'est supprimé, et tout peut être remis en place.

// Family : les fichiers d'une même famille, et le sous-dossier qui les attend.
type Family struct {
	Name  string   `json:"name"`
	Count int      `json:"count"`
	Bytes int64    `json:"bytes"`
	Files []string `json:"files"` // quelques noms, pour l'aperçu
}

var families = []struct {
	name string
	exts []string
}{
	{"Images", []string{".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".bmp", ".svg", ".avif", ".tif", ".tiff", ".psd", ".ico"}},
	{"Vidéos", append([]string{".mpg", ".mpeg"}, videoExt...)},
	{"Musique", append([]string{".mid", ".aiff"}, audioExt...)},
	{"Documents", []string{".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md", ".xls", ".xlsx", ".ods", ".csv", ".ppt", ".pptx", ".odp", ".epub"}},
	{"Archives", []string{".zip", ".rar", ".7z", ".tar", ".gz", ".xz", ".iso"}},
	{"Programmes", []string{".exe", ".msi", ".msix", ".appx", ".deb", ".dmg", ".apk", ".jar"}},
}

func familyOf(name string) string {
	for _, f := range families {
		if is(name, f.exts) {
			return i18n.T(f.name)
		}
	}
	return ""
}

const settleTime = 2 * time.Minute // un fichier tout juste arrivé est peut-être encore en train de s'écrire

type loose struct {
	name, family string
	bytes        int64
}

// looseFiles : les fichiers à ranger, au premier niveau seulement. Les dossiers, les raccourcis,
// les téléchargements en cours et les types inconnus restent où ils sont.
func (m *Module) looseFiles(now time.Time) ([]loose, error) {
	entries, err := os.ReadDir(m.downloads)
	if err != nil {
		return nil, errors.New("le dossier Téléchargements est introuvable")
	}
	self, _ := os.Executable()
	var out []loose
	for _, e := range entries {
		f := familyOf(e.Name())
		if f == "" || !e.Type().IsRegular() || strings.HasPrefix(e.Name(), ".") || strings.EqualFold(filepath.Join(m.downloads, e.Name()), self) {
			continue // Hune lui-même ne se range pas : ses raccourcis ne le trouveraient plus
		}
		info, err := e.Info()
		if err != nil || now.Sub(info.ModTime()) < settleTime {
			continue
		}
		out = append(out, loose{e.Name(), f, info.Size()})
	}
	return out, nil
}

func (m *Module) preview(now time.Time) ([]Family, error) {
	files, err := m.looseFiles(now)
	if err != nil {
		return nil, err
	}
	out := []Family{}
	for _, f := range families {
		name := i18n.T(f.name)
		g := Family{Name: name, Files: []string{}}
		for _, l := range files {
			if l.family != name {
				continue
			}
			g.Count++
			g.Bytes += l.bytes
			if len(g.Files) < 30 {
				g.Files = append(g.Files, l.name)
			}
		}
		if g.Count > 0 {
			out = append(out, g)
		}
	}
	return out, nil
}

// move : un fichier rangé, pour pouvoir le remettre. Chemins relatifs à Téléchargements.
type move struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type sortResult struct {
	Moved   int `json:"moved"`
	Skipped int `json:"skipped"` // encore ouverts par un programme
}

func (m *Module) lastMoves() []move {
	var moves []move
	if b, err := os.ReadFile(m.undoPath); err == nil {
		_ = json.Unmarshal(b, &moves)
	}
	return moves
}

func (m *Module) saveMoves(moves []move) error {
	b, err := json.Marshal(moves)
	if err != nil {
		return err
	}
	if err := os.WriteFile(m.undoPath+".part", b, 0o600); err != nil {
		return err
	}
	return os.Rename(m.undoPath+".part", m.undoPath)
}

func (m *Module) sort(names []string, now time.Time) (sortResult, error) {
	m.sorting.Lock()
	defer m.sorting.Unlock()
	var res sortResult
	files, err := m.looseFiles(now)
	if err != nil {
		return res, err
	}
	moves := []move{}
	for _, l := range files {
		if !slices.Contains(names, l.family) {
			continue
		}
		dir := filepath.Join(m.downloads, l.family)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			res.Skipped++
			continue
		}
		dest, err := moveInto(filepath.Join(m.downloads, l.name), dir, l.name)
		if err != nil {
			res.Skipped++
			continue
		}
		moves = append(moves, move{From: l.name, To: filepath.Join(l.family, filepath.Base(dest))})
		res.Moved++
		if res.Moved%50 == 0 { // « Annuler » marche même si Hune est coupé en plein rangement
			_ = m.saveMoves(moves)
		}
	}
	if res.Moved == 0 {
		return res, nil // rien n'a bougé : le rangement d'avant reste annulable
	}
	return res, m.saveMoves(moves)
}

// undo remet les fichiers du dernier rangement à leur place. Un fichier déplacé ou supprimé
// depuis par l'utilisateur est simplement ignoré.
func (m *Module) undo() (sortResult, error) {
	m.sorting.Lock()
	defer m.sorting.Unlock()
	var res sortResult
	left := []move{}
	for _, mv := range m.lastMoves() {
		if !filepath.IsLocal(mv.From) || !filepath.IsLocal(mv.To) {
			continue
		}
		src := filepath.Join(m.downloads, mv.To)
		if _, err := os.Lstat(src); err != nil {
			continue
		}
		if _, err := moveInto(src, m.downloads, filepath.Base(mv.From)); err != nil {
			res.Skipped++
			left = append(left, mv)
			continue
		}
		res.Moved++
		_ = os.Remove(filepath.Dir(src)) // ne retire le sous-dossier que s'il est vide
	}
	return res, m.saveMoves(left)
}

func (m *Module) sortRoutes(add func(string, http.HandlerFunc)) {
	add("GET /api/toolbox/downloads", func(w http.ResponseWriter, r *http.Request) {
		list, err := m.preview(time.Now())
		reply(w, list, err)
	})
	add("POST /api/toolbox/downloads/sort", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Families []string `json:"families"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		res, err := m.sort(in.Families, time.Now())
		reply(w, res, err)
	})
	add("POST /api/toolbox/downloads/undo", func(w http.ResponseWriter, r *http.Request) {
		res, err := m.undo()
		reply(w, res, err)
	})
}
