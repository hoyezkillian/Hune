package care

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

const (
	tempAge     = 7 * 24 * time.Hour  // même délai que le Nettoyage de disque de Windows
	downloadAge = 60 * 24 * time.Hour // « vieux » téléchargement : pas touché depuis 2 mois
	minDupSize  = 1 << 20             // doublons : on ignore les fichiers de moins de 1 Mo
	maxListed   = 100                 // les plus gros d'abord ; au-delà la page serait illisible
	sampleSize  = 64 << 10
)

// Scan : résultat de la dernière recherche (rien n'est supprimé à cette étape).
type Scan struct {
	State      string     `json:"state"` // idle | running | done
	Step       string     `json:"step"`
	FinishedAt *time.Time `json:"finishedAt"`
	Temp       TempInfo   `json:"temp"`
	Downloads  []Item     `json:"downloads"`
	Duplicates []Group    `json:"duplicates"`
	// éléments trouvés mais non listés (au-delà de maxListed)
	MoreDownloads  int `json:"moreDownloads"`
	MoreDuplicates int `json:"moreDuplicates"`
}

type TempInfo struct {
	Files int   `json:"files"`
	Bytes int64 `json:"bytes"`
}

// Item : un fichier ou un dossier que l'utilisateur peut mettre à la corbeille.
type Item struct {
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Folder string    `json:"folder"`
	Bytes  int64     `json:"bytes"`
	Date   time.Time `json:"date"`
	Dir    bool      `json:"dir"`
	// Installer : programme d'installation, facile à retélécharger
	Installer bool `json:"installer"`

	path string
}

// Group : plusieurs exemplaires du même fichier, le plus ancien en premier.
type Group struct {
	ID    string `json:"id"`
	Bytes int64  `json:"bytes"` // taille d'un exemplaire
	Files []Item `json:"files"`
}

func (g Group) wasted() int64 { return g.Bytes * int64(len(g.Files)-1) }

type dirs struct {
	temp      []string
	downloads string
	personal  []string // dossiers où chercher les doublons
}

func newItem(path string, bytes int64, date time.Time, dir bool) Item {
	sum := sha256.Sum256([]byte(path))
	ext := strings.ToLower(filepath.Ext(path))
	return Item{
		ID: hex.EncodeToString(sum[:8]), Name: filepath.Base(path), Folder: filepath.Dir(path), Bytes: bytes, Date: date, Dir: dir,
		Installer: !dir && (ext == ".exe" || ext == ".msi" || ext == ".iso" || ext == ".deb" || ext == ".dmg" || ext == ".msix"),
		path:      path,
	}
}

func runScan(d dirs, now time.Time, step func(string)) Scan {
	out := Scan{State: "done"}
	for _, t := range d.temp {
		for _, e := range oldTemp(t, now) {
			out.Temp.Files += e.files
			out.Temp.Bytes += e.bytes
		}
	}
	step("Recherche des fichiers en double")
	groups := findDuplicates(d.personal)
	step("Tri des téléchargements")
	inGroup := map[string]bool{}
	for _, g := range groups {
		for _, f := range g.Files {
			inGroup[f.path] = true
		}
	}
	out.Downloads = oldDownloads(d.downloads, now, inGroup)

	sort.SliceStable(out.Downloads, func(i, j int) bool { return out.Downloads[i].Bytes > out.Downloads[j].Bytes })
	sort.SliceStable(groups, func(i, j int) bool { return groups[i].wasted() > groups[j].wasted() })
	if n := len(out.Downloads) - maxListed; n > 0 {
		out.Downloads, out.MoreDownloads = out.Downloads[:maxListed], n
	}
	if n := len(groups) - maxListed; n > 0 {
		groups, out.MoreDuplicates = groups[:maxListed], n
	}
	out.Duplicates = groups
	end := time.Now().UTC()
	out.FinishedAt = &end
	return out
}

// ── Fichiers temporaires ─────────────────────────────────────

type tempEntry struct {
	name  string // premier niveau du dossier temporaire
	files int
	bytes int64
}

// oldTemp liste les éléments d'un dossier temporaire dont AUCUN fichier n'a bougé depuis
// tempAge : un dossier est pris en entier ou laissé en entier, un programme peut s'en servir.
func oldTemp(dir string, now time.Time) []tempEntry {
	if !looksTemp(dir) {
		return nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var out []tempEntry
	for _, e := range entries {
		if runtime.GOOS != "windows" && strings.HasPrefix(e.Name(), ".") {
			continue // sockets de session (.X11-unix…)
		}
		s, ok := measure(filepath.Join(dir, e.Name()))
		if !ok || s.other || now.Sub(s.newest) < tempAge {
			continue
		}
		out = append(out, tempEntry{name: e.Name(), files: s.files, bytes: s.bytes})
	}
	return out
}

// looksTemp évite le pire si la variable TEMP est mal réglée (ex. « C:\ »).
func looksTemp(dir string) bool {
	b := strings.ToLower(filepath.Base(filepath.Clean(dir)))
	return strings.Contains(b, "temp") || strings.Contains(b, "tmp") || b == "crashdumps"
}

type size struct {
	files  int
	bytes  int64
	newest time.Time
	other  bool // contient un lien, un raccourci de dossier, un fichier « cloud »… : on n'y touche pas
}

// measure additionne un fichier ou un dossier entier. ok = false si une partie est illisible.
func measure(path string) (size, bool) {
	var s size
	self, _ := os.Executable()
	err := filepath.WalkDir(path, func(p string, e fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := e.Info()
		if err != nil {
			return err
		}
		if t := fileDate(info); t.After(s.newest) {
			s.newest = t
		}
		switch {
		case e.IsDir():
		case !info.Mode().IsRegular() || cloudOnly(info) || strings.EqualFold(p, self):
			s.other = true
		default:
			s.files++
			s.bytes += info.Size()
		}
		return nil
	})
	return s, err == nil
}

// ── Vieux téléchargements ────────────────────────────────────

func oldDownloads(dir string, now time.Time, skip map[string]bool) []Item {
	out := []Item{}
	if dir == "" {
		return out
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return out
	}
	for _, e := range entries {
		p := filepath.Join(dir, e.Name())
		if strings.HasPrefix(e.Name(), ".") || strings.EqualFold(e.Name(), "desktop.ini") || skip[p] {
			continue
		}
		s, ok := measure(p)
		if !ok || s.other || s.files == 0 || now.Sub(s.newest) < downloadAge {
			continue
		}
		out = append(out, newItem(p, s.bytes, s.newest, e.IsDir()))
	}
	return out
}

// ── Doublons ─────────────────────────────────────────────────

// Dossiers où des fichiers identiques sont normaux (projets, applis) : y toucher casserait quelque chose.
var skipDirs = map[string]bool{"node_modules": true, "appdata": true, "$recycle.bin": true, "steamapps": true, "venv": true, "__pycache__": true}

type found struct {
	path string
	info fs.FileInfo
}

// findDuplicates compare d'abord les tailles, puis un échantillon, puis le contenu entier :
// seuls les vrais candidats sont lus jusqu'au bout.
func findDuplicates(roots []string) []Group {
	bySize := map[int64][]found{}
	seen := map[string]bool{}
	for _, root := range roots {
		_ = filepath.WalkDir(root, func(p string, e fs.DirEntry, err error) error {
			if err != nil {
				return nil // dossier illisible : on passe
			}
			name := strings.ToLower(e.Name())
			if e.IsDir() {
				if p == root {
					return nil
				}
				if strings.HasPrefix(name, ".") || skipDirs[name] || isProject(p) {
					return filepath.SkipDir
				}
				return nil
			}
			if seen[p] || !e.Type().IsRegular() {
				return nil
			}
			seen[p] = true
			info, err := e.Info()
			if err != nil || info.Size() < minDupSize || cloudOnly(info) {
				return nil // un fichier « cloud » serait téléchargé rien qu'en le lisant
			}
			bySize[info.Size()] = append(bySize[info.Size()], found{p, info})
			return nil
		})
	}
	groups := []Group{}
	for bytes, files := range bySize {
		for _, sample := range split(files, sampleHash) {
			for sum, same := range split(sample, fullHash) {
				same = distinct(same)
				if len(same) < 2 {
					continue
				}
				g := Group{ID: sum[:16], Bytes: bytes}
				for _, f := range same {
					g.Files = append(g.Files, newItem(f.path, bytes, f.info.ModTime(), false))
				}
				sort.SliceStable(g.Files, func(i, j int) bool {
					a, b := g.Files[i], g.Files[j]
					return a.Date.Before(b.Date) || (a.Date.Equal(b.Date) && a.path < b.path)
				})
				groups = append(groups, g)
			}
		}
	}
	sort.Slice(groups, func(i, j int) bool { return groups[i].ID < groups[j].ID })
	return groups
}

func isProject(dir string) bool {
	_, err := os.Stat(filepath.Join(dir, ".git"))
	return err == nil
}

// split range les fichiers par empreinte et oublie ceux qui sont seuls.
func split(files []found, hash func(string) (string, error)) map[string][]found {
	out := map[string][]found{}
	if len(files) < 2 {
		return out
	}
	for _, f := range files {
		if h, err := hash(f.path); err == nil {
			out[h] = append(out[h], f)
		}
	}
	for h, l := range out {
		if len(l) < 2 {
			delete(out, h)
		}
	}
	return out
}

// distinct retire les « liens physiques » : deux noms pour le même fichier, qui ne prend sa place qu'une fois.
func distinct(files []found) []found {
	var out []found
	for _, f := range files {
		dup := false
		for _, o := range out {
			dup = dup || os.SameFile(f.info, o.info)
		}
		if !dup {
			out = append(out, f)
		}
	}
	return out
}

func sampleHash(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.CopyN(h, f, sampleSize)
	return hex.EncodeToString(h.Sum(nil)), err
}

func fullHash(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	_, err = io.Copy(h, f)
	return hex.EncodeToString(h.Sum(nil)), err
}
