package transfer

// Au démarrage, avant les modules : met en place la sauvegarde choisie dans la page.

import (
	"encoding/json"
	"errors"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/home"
)

const (
	pendingFile = "restore.json"
	// beforeDir garde les réglages remplacés par le dernier retour, au cas où.
	beforeDir = "avant-restauration"
)

// Result : ce qui s'est passé au dernier retour, à montrer dans la page.
type Result struct {
	At time.Time `json:"at"`
	// Skipped : ce qui n'a pas pu être repris.
	Skipped []Skipped `json:"skipped"`
}

// Skipped : Item est le nom d'un fichier ou d'une table ("" = tout). Name précise lequel, pour une
// sauvegarde de dossier dont le dossier n'existe pas ici.
type Skipped struct {
	Item string `json:"item"`
	Name string `json:"name"`
}

// pending : une sauvegarde déjà vérifiée et déverrouillée. Écrite pour quelques secondes,
// lisible par l'utilisateur seul, comme les fichiers de réglages eux-mêmes.
type pending struct {
	Home   string           `json:"home"`
	Files  map[string]any   `json:"files"`
	Tables map[string][]row `json:"tables"`
}

// Apply met en place la sauvegarde en attente dans dir. nil s'il n'y en a pas.
func Apply(dir string) *Result {
	path := filepath.Join(dir, pendingFile)
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	// Retiré d'abord : un fichier abîmé ne doit pas bloquer chaque démarrage.
	if err := os.Remove(path); err != nil {
		log.Printf("retour des réglages : %v", err)
		return nil
	}
	res := &Result{At: time.Now(), Skipped: []Skipped{}}
	var p pending
	if err := decode(b, &p); err != nil {
		log.Printf("retour des réglages : %v", err)
		res.Skipped = append(res.Skipped, Skipped{})
		return res
	}
	before := filepath.Join(dir, beforeDir)
	_ = os.RemoveAll(before)
	if err := os.MkdirAll(before, 0o700); err != nil {
		log.Printf("retour des réglages : %v", err)
	}
	for _, s := range sources {
		saved, ok := p.Files[s.name]
		if !ok {
			continue
		}
		skipped, err := restoreFile(dir, before, p.Home, s, saved)
		res.Skipped = append(res.Skipped, skipped...)
		if err != nil {
			log.Printf("retour des réglages, %s : %v", s.name, err)
			res.Skipped = append(res.Skipped, Skipped{Item: s.name})
		}
	}
	for _, t := range tables {
		list := p.Tables[t.key()]
		if len(list) == 0 {
			continue
		}
		db, err := openDB(dir, t.db)
		if err == nil {
			err = addRows(db, t.name, list)
			db.Close()
		}
		if err != nil {
			log.Printf("retour des réglages, %s : %v", t.key(), err)
			res.Skipped = append(res.Skipped, Skipped{Item: t.key()})
		}
	}
	return res
}

func restoreFile(dir, before, oldHome string, s source, saved any) (skipped []Skipped, err error) {
	path := filepath.Join(dir, s.name)
	var local any
	if b, err := os.ReadFile(path); err == nil {
		if err := os.WriteFile(filepath.Join(before, s.name), b, 0o600); err != nil {
			return nil, err // sans copie de secours, on ne remplace rien
		}
		_ = decode(b, &local) // illisible : la sauvegarde prend toute la place
	} else if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}

	saved, skipped = fit(s.name, saved, oldHome)
	doc := saved
	switch {
	case len(s.lists) == 1 && s.lists[0] == "":
		doc = union(saved, local)
	case s.secret:
	default:
		in, ok := saved.(map[string]any)
		if !ok {
			return skipped, ErrFile
		}
		here, _ := local.(map[string]any)
		if here == nil {
			here = map[string]any{}
		}
		for _, l := range s.lists {
			if v, ok := in[l]; ok {
				in[l] = union(v, here[l])
			}
		}
		if len(s.only) == 0 {
			doc = merge(s.name, in, here)
			break
		}
		for _, k := range s.only { // le reste du fichier appartient à ce PC
			if v, ok := in[k]; ok && slices.Contains(exact, k) {
				here[k] = v
			} else if ok {
				here[k] = merge(s.name, v, here[k])
			}
		}
		doc = here
	}
	b, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return skipped, err
	}
	return skipped, write(path, b)
}

// write passe par un fichier à part : une coupure ne laisse jamais un réglage à moitié écrit.
func write(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// fit adapte un réglage à ce PC et refait les contrôles des modules : le fichier vient de
// l'extérieur, il a pu être modifié.
func fit(name string, doc any, oldHome string) (any, []Skipped) {
	var skipped []Skipped
	m, _ := doc.(map[string]any)
	switch name {
	case "editor.json": // un dossier absent ici : Hune reprend celui par défaut
		for k, v := range m {
			dir, ok := v.(string)
			if !ok || dir == "" {
				continue
			}
			if dir = moveHome(dir, oldHome); !isDir(dir) {
				dir = ""
			}
			m[k] = dir
		}
	case "backups.json":
		list, _ := doc.([]any)
		kept := []any{}
		for _, x := range list {
			job, _ := x.(map[string]any)
			b, _ := json.Marshal(job)
			var in home.JobInput
			if id(x) == "" || json.Unmarshal(b, &in) != nil {
				continue
			}
			in.Source, in.Destination = moveHome(in.Source, oldHome), moveHome(in.Destination, oldHome)
			in, err := home.Validate(in)
			if err != nil {
				skipped = append(skipped, Skipped{Item: name, Name: in.Name})
				continue
			}
			job["source"], job["destination"], job["everyHours"], job["keep"] = in.Source, in.Destination, in.EveryHours, in.Keep
			kept = append(kept, job)
		}
		return kept, skipped
	case "modes.json":
		modes, _ := m["modes"].(map[string]any)
		for _, x := range modes {
			mode, _ := x.(map[string]any)
			open, ok := mode["open"].([]any)
			if !ok {
				continue
			}
			kept := []any{}
			for _, it := range open {
				item, _ := it.(map[string]any)
				address, _ := item["id"].(string)
				if item["kind"] == "app" || item["kind"] == "site" && isWeb(address) {
					kept = append(kept, it)
				}
			}
			mode["open"] = kept
		}
	}
	dropBadWebhooks(doc)
	return doc, skipped
}

func isWeb(address string) bool {
	u, err := url.Parse(address)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func isDir(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.IsDir()
}

// moveHome : C:\Users\ancien\Videos devient C:\Users\nouveau\Videos.
func moveHome(path, oldHome string) string {
	here, err := os.UserHomeDir()
	if err != nil || oldHome == "" || len(path) < len(oldHome) || !strings.EqualFold(path[:len(oldHome)], oldHome) {
		return path
	}
	rest := path[len(oldHome):]
	if rest != "" && rest[0] != '\\' && rest[0] != '/' {
		return path // C:\Users\paul n'est pas dans C:\Users\pa
	}
	return here + rest
}

// dropBadWebhooks : Hune n'envoie des messages qu'à Discord, jamais à une autre adresse.
func dropBadWebhooks(v any) {
	m, _ := v.(map[string]any)
	for k, x := range m {
		if s, ok := x.(string); ok && s != "" && strings.HasSuffix(strings.ToLower(k), "webhook") && !alerts.ValidWebhook(s) {
			delete(m, k)
		}
		dropBadWebhooks(x)
	}
}
