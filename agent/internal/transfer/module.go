package transfer

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

const (
	appName = "hune"
	format  = 1
	// maxFile : un fichier normal pèse quelques centaines de Ko.
	maxFile = 32 << 20
)

var (
	ErrFile  = errors.New("ce fichier n'est pas une sauvegarde de Hune, ou il est abîmé")
	errNewer = errors.New("cette sauvegarde vient d'un Hune plus récent : mets d'abord Hune à jour")
)

// File : le contenu d'un fichier .hune.
type File struct {
	App     string    `json:"app"`
	Format  int       `json:"format"`
	Version string    `json:"version"` // Hune qui l'a écrit
	At      time.Time `json:"at"`
	PC      string    `json:"pc"`   // nom du PC, pour s'y retrouver
	Home    string    `json:"home"` // dossier de l'utilisateur, pour adapter les chemins
	// Browser : réglages d'affichage, gardés par la page (web/src/modules/transfer/browser.ts).
	Browser map[string]string `json:"browser"`
	Files   map[string]any    `json:"files"`
	Tables  map[string][]row  `json:"tables"`
	Locked  *Locked           `json:"locked,omitempty"`
}

type Module struct {
	Dir     string
	Version string
	Last    *Result // dernier retour, donné par Apply au démarrage
	// Busy dit pourquoi Hune ne peut pas redémarrer maintenant ("" = il peut).
	Busy func() string
	// Restart relance Hune une fois la réponse partie.
	Restart func() error
}

// Save rassemble les réglages. password vide = sans les comptes ni les clés.
func (m *Module) Save(browser map[string]string, password string) (*File, error) {
	f := &File{App: appName, Format: format, Version: m.Version, At: time.Now().UTC(), Browser: browser, Files: map[string]any{}, Tables: map[string][]row{}}
	f.PC, _ = os.Hostname()
	f.Home, _ = os.UserHomeDir()
	secrets := map[string]map[string]any{}
	for _, s := range sources {
		b, err := os.ReadFile(filepath.Join(m.Dir, s.name))
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		var doc any
		if err := decode(b, &doc); err != nil {
			log.Printf("sauvegarde des réglages, %s : %v", s.name, err)
			continue
		}
		if all, ok := doc.(map[string]any); ok && len(s.only) > 0 {
			part := map[string]any{}
			for _, k := range s.only {
				if v, ok := all[k]; ok {
					part[k] = v
				}
			}
			doc = part
		}
		plain, hidden := split(s, doc)
		if plain != nil {
			f.Files[s.name] = plain
		}
		if len(hidden) > 0 {
			secrets[s.name] = hidden
		}
	}
	for _, t := range tables {
		db, err := openDB(m.Dir, t.db)
		if err != nil {
			continue // module jamais ouvert
		}
		list, err := readTable(db, t.name)
		db.Close()
		if err != nil {
			return nil, err
		}
		if len(list) > 0 {
			f.Tables[t.key()] = list
		}
	}
	if password != "" {
		l, err := lock(password, secrets)
		if err != nil {
			return nil, err
		}
		f.Locked = l
	}
	return f, nil
}

func (f *File) check() error {
	if f.App != appName || f.Format < 1 {
		return ErrFile
	}
	if f.Format > format {
		return errNewer
	}
	return nil
}

// prepare vérifie le fichier et range ce qu'il faudra mettre en place au prochain démarrage.
func (m *Module) prepare(f *File, password string) error {
	if err := f.check(); err != nil {
		return err
	}
	secrets := map[string]map[string]any{}
	if password != "" && f.Locked != nil {
		var err error
		if secrets, err = f.Locked.open(password); err != nil {
			return err
		}
	}
	p := pending{Home: f.Home, Files: map[string]any{}, Tables: f.Tables}
	for _, s := range sources {
		plain, has := f.Files[s.name]
		if has {
			plain, _ = split(s, plain) // un secret n'a rien à faire dans la partie lisible
		}
		if hidden := secrets[s.name]; len(hidden) > 0 {
			plain, has = join(plain, hidden), true
		}
		if has && plain != nil {
			p.Files[s.name] = plain
		}
	}
	b, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return write(filepath.Join(m.Dir, pendingFile), b)
}

// Summary : ce que contient un fichier, montré avant de remplacer quoi que ce soit.
type Summary struct {
	At      time.Time `json:"at"`
	PC      string    `json:"pc"`
	Version string    `json:"version"`
	Locked  bool      `json:"locked"` // des comptes et des clés sont chiffrés dedans
	Items   []string  `json:"items"`  // noms de fichiers et de tables
	// Backups : les dossiers que ces réglages feront copier, à relire avant d'accepter.
	Backups []string `json:"backups"`
}

func (f *File) summary() Summary {
	s := Summary{At: f.At, PC: f.PC, Version: f.Version, Locked: f.Locked != nil, Items: []string{}, Backups: []string{}}
	for _, x := range sources {
		doc, ok := f.Files[x.name]
		if list, isList := doc.([]any); !ok || isList && len(list) == 0 {
			continue
		}
		s.Items = append(s.Items, x.name)
	}
	for _, t := range tables {
		if len(f.Tables[t.key()]) > 0 {
			s.Items = append(s.Items, t.key())
		}
	}
	jobs, _ := f.Files["backups.json"].([]any)
	for _, j := range jobs {
		job, _ := j.(map[string]any)
		from, _ := job["source"].(string)
		to, _ := job["destination"].(string)
		s.Backups = append(s.Backups, from+" → "+to)
	}
	return s
}

func (m *Module) Routes(add func(pattern string, h http.HandlerFunc)) {
	add("GET /api/transfer", func(w http.ResponseWriter, _ *http.Request) {
		httpx.JSON(w, map[string]any{"last": m.Last})
	})
	add("POST /api/transfer/save", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Browser  map[string]string `json:"browser"`
			Password string            `json:"password"`
		}
		if !httpx.Decode(w, r, maxFile, &in) {
			return
		}
		if in.Password != "" && utf8.RuneCountInString(in.Password) < MinPassword {
			httpx.Error(w, http.StatusBadRequest, "mot de passe trop court : 8 caractères au moins")
			return
		}
		f, err := m.Save(in.Browser, in.Password)
		if err != nil {
			log.Printf("sauvegarde des réglages : %v", err)
			httpx.Error(w, http.StatusInternalServerError, "Hune n'a pas pu lire tous tes réglages")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		httpx.JSON(w, f)
	})
	add("POST /api/transfer/check", func(w http.ResponseWriter, r *http.Request) {
		f, ok := readFile(w, r, nil)
		if !ok {
			return
		}
		httpx.JSON(w, f.summary())
	})
	add("POST /api/transfer/restore", func(w http.ResponseWriter, r *http.Request) {
		var password string
		f, ok := readFile(w, r, &password)
		if !ok {
			return
		}
		if why := m.Busy(); why != "" {
			httpx.Error(w, http.StatusConflict, why)
			return
		}
		if err := m.prepare(f, password); err != nil {
			code, msg := http.StatusBadRequest, err.Error()
			if !errors.Is(err, ErrPassword) && !errors.Is(err, ErrFile) && !errors.Is(err, errNewer) {
				log.Printf("retour des réglages : %v", err)
				code, msg = http.StatusInternalServerError, "impossible de préparer le retour de tes réglages"
			}
			httpx.Error(w, code, msg)
			return
		}
		if err := m.Restart(); err != nil {
			_ = os.Remove(filepath.Join(m.Dir, pendingFile))
			log.Printf("retour des réglages : %v", err)
			httpx.Error(w, http.StatusInternalServerError, "Hune n'a pas pu redémarrer : rien n'a changé")
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})
}

// readFile lit {"file": …, "password": …}. En cas d'échec, la réponse est déjà partie.
func readFile(w http.ResponseWriter, r *http.Request, password *string) (*File, bool) {
	var in struct {
		File     json.RawMessage `json:"file"`
		Password string          `json:"password"`
	}
	if !httpx.Decode(w, r, maxFile, &in) {
		return nil, false
	}
	var f File
	err := decode(in.File, &f)
	if err != nil {
		err = ErrFile
	} else {
		err = f.check()
	}
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return nil, false
	}
	if password != nil {
		*password = in.Password
	}
	return &f, true
}
