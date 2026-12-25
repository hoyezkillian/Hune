// Package toolbox : page « Outils », les petits services qu'on cherche d'habitude sur un site.
//
//   - vidéo et son : compresser pour Discord, convertir (video.go) ;
//   - photos d'iPhone (HEIC) en JPG ou PNG (image.go ; les autres images se convertissent
//     dans la page, sans passer par l'agent) ;
//   - PDF : assembler, garder des pages, images en PDF (pdf.go) ;
//   - récupérer sa vidéo YouTube ou TikTok en .mp4 (link.go) ;
//   - capture d'écran (capture_windows.go) et rangement des téléchargements (sort.go).
//
// Tout se fait sur ce PC : aucun fichier n'est envoyé en ligne. La page n'envoie jamais de
// chemin, seulement le contenu des fichiers déposés, puis des identifiants. Les fichiers
// d'origine ne sont jamais modifiés ; les résultats vont dans Téléchargements\Hune.
package toolbox

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

// Deps : ce que la page demande aux autres modules (branché dans cmd/hune/toolbox.go).
type Deps struct {
	// Tool donne le chemin de "ffmpeg", "yt-dlp" ou "deno", installé au besoin par HUNE Editor.
	Tool func(ctx context.Context, name string, step func(string)) (string, error)
	// Local : la page est ouverte sur ce PC. Faux en mode mot de passe (elle peut être sur un
	// téléphone) : ni capture d'écran, ni presse-papiers, ni ouverture de dossier.
	Local bool
}

// Job : une tâche en cours ou finie, et le fichier qu'elle a donné.
type Job struct {
	ID       string    `json:"id"`
	Kind     string    `json:"kind"` // "discord", "mp4", "mp3", "gif", "image", "pdf", "link", "capture"
	Title    string    `json:"title"`
	State    string    `json:"state"` // "running", "done", "error"
	Step     string    `json:"step"`
	Progress float64   `json:"progress"`
	Error    string    `json:"error"`
	Started  time.Time `json:"started"`
	File     string    `json:"file"` // nom du fichier obtenu
	Bytes    int64     `json:"bytes"`
	Note     string    `json:"note"` // ce qu'il faut savoir du résultat (« en 720p »…)

	path   string
	cancel context.CancelFunc
}

// Overview : ce que renvoie GET /api/toolbox.
type Overview struct {
	Local     bool   `json:"local"`     // ouvrir le dossier du résultat
	Windows   bool   `json:"windows"`   // capture d'écran et presse-papiers
	OutputDir string `json:"outputDir"` // où arrivent les fichiers
	Jobs      []Job  `json:"jobs"`
	CanUndo   int    `json:"canUndo"` // fichiers rangés la dernière fois, qu'on peut remettre
}

type upload struct {
	name string // nom d'origine, pour nommer le résultat
	path string
	at   time.Time
}

type Module struct {
	// OnDone est appelé avec le type de la tâche quand elle a réussi. Optionnel.
	OnDone func(kind string)

	deps      Deps
	work      string // fichiers déposés et brouillons, vidé à chaque lancement
	undoPath  string // toolbox.json : le dernier rangement
	downloads string
	output    string

	mu      sync.Mutex
	jobs    []*Job
	uploads map[string]upload
	heavy   chan struct{} // une seule vidéo à la fois : le PC doit rester utilisable
	sorting sync.Mutex
}

// New : dir = dossier de réglages de Hune.
func New(dir string, deps Deps) *Module {
	d := downloadsDir()
	m := &Module{deps: deps, work: filepath.Join(dir, "toolbox"), undoPath: filepath.Join(dir, "toolbox.json"), downloads: d,
		output: filepath.Join(d, "Hune"), uploads: map[string]upload{}, heavy: make(chan struct{}, 1)}
	_ = os.RemoveAll(m.work) // restes d'une session coupée en plein travail
	return m
}

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (m *Module) Overview() Overview {
	ov := Overview{Local: m.deps.Local, Windows: m.deps.Local && isWindows, OutputDir: m.output, Jobs: []Job{}, CanUndo: len(m.lastMoves())}
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		ov.Jobs = append(ov.Jobs, *j)
	}
	return ov
}

// result : ce qu'une tâche a fabriqué dans son dossier de travail.
type result struct {
	path string
	name string // nom voulu, extension comprise
	note string
}

// start lance une tâche. Son dossier de travail et les fichiers déposés sont effacés à la fin ;
// seul le résultat est gardé, dans Téléchargements\Hune.
func (m *Module) start(kind, title string, inputs []upload, heavy bool, run func(ctx context.Context, j *Job, dir string) (result, error)) Job {
	ctx, cancel := context.WithCancel(context.Background())
	j := &Job{ID: newID(), Kind: kind, Title: title, State: "running", Step: "préparation…", Started: time.Now(), cancel: cancel}
	m.mu.Lock()
	m.jobs = append([]*Job{j}, m.jobs...)
	// On garde les 20 dernières tâches, sans jamais oublier une tâche encore en cours.
	for i := len(m.jobs) - 1; i >= 0 && len(m.jobs) > 20; i-- {
		if m.jobs[i].State != "running" {
			m.jobs = slices.Delete(m.jobs, i, i+1)
		}
	}
	first := *j
	m.mu.Unlock()
	go func() {
		defer cancel()
		dir := filepath.Join(m.work, "job-"+j.ID)
		path, note, err := m.perform(ctx, j, dir, heavy, run)
		_ = os.RemoveAll(dir)
		for _, in := range inputs {
			_ = os.Remove(in.path)
		}
		if err == nil && m.OnDone != nil {
			m.OnDone(kind)
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		switch {
		case err != nil && ctx.Err() != nil:
			j.State, j.Error = "error", "annulé"
		case err != nil:
			j.State, j.Error = "error", err.Error()
		default:
			j.State, j.Progress, j.Step, j.Note = "done", 1, "", note
			j.path, j.File = path, filepath.Base(path)
			if st, err := os.Stat(path); err == nil {
				j.Bytes = st.Size()
			}
		}
	}()
	return first
}

func (m *Module) perform(ctx context.Context, j *Job, dir string, heavy bool, run func(context.Context, *Job, string) (result, error)) (path, note string, err error) {
	if heavy {
		m.update(j, "en attente de la tâche précédente…", -1)
		select {
		case m.heavy <- struct{}{}:
			defer func() { <-m.heavy }()
		case <-ctx.Done():
			return "", "", ctx.Err()
		}
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", "", err
	}
	res, err := run(ctx, j, dir)
	if err == nil {
		err = ctx.Err()
	}
	if err != nil {
		return "", "", err
	}
	path, err = m.keep(res.path, res.name)
	return path, res.note, err
}

func (m *Module) update(j *Job, step string, progress float64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if step != "" {
		j.Step = step
	}
	if progress >= 0 {
		j.Progress = min(progress, 1)
	}
}

// keep range un fichier fini dans Téléchargements\Hune, sans jamais écraser un autre fichier.
func (m *Module) keep(src, name string) (string, error) {
	if err := os.MkdirAll(m.output, 0o755); err != nil {
		return "", err
	}
	return moveInto(src, m.output, safeName(name))
}

// safeName : un nom accepté par Windows, 100 caractères au plus.
func safeName(name string) string {
	ext := filepath.Ext(name)
	base := strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"/\|?*`, r) || r < 32 {
			return '-'
		}
		return r
	}, strings.TrimSuffix(name, ext))
	if r := []rune(base); len(r) > 100 {
		base = string(r[:100])
	}
	base = strings.Trim(base, ". ")
	// CON, NUL, COM1… sont réservés par Windows, quelle que soit l'extension.
	if u := strings.ToUpper(base); base == "" || slices.Contains([]string{"CON", "PRN", "AUX", "NUL"}, u) ||
		len(u) == 4 && (strings.HasPrefix(u, "COM") || strings.HasPrefix(u, "LPT")) {
		base = "fichier-" + time.Now().Format("2006-01-02-150405")
	}
	return base + ext
}

// moveInto déplace src dans dir sous le nom name, ou « name (2) » s'il est déjà pris.
func moveInto(src, dir, name string) (string, error) {
	ext := filepath.Ext(name)
	base := strings.TrimSuffix(name, ext)
	for i := 1; i < 10000; i++ {
		dest := filepath.Join(dir, name)
		if i > 1 {
			dest = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", base, i, ext))
		}
		// O_EXCL réserve le nom : deux tâches qui finissent ensemble ne se marchent pas dessus.
		f, err := os.OpenFile(dest, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return "", err
		}
		f.Close()
		if err := os.Rename(src, dest); err == nil {
			return dest, nil
		}
		if err := copyFile(src, dest); err != nil { // autre disque : copier, puis retirer l'original
			_ = os.Remove(dest)
			return "", err
		}
		if err := os.Remove(src); err != nil {
			_ = os.Remove(dest) // original encore ouvert ailleurs : on ne laisse pas deux copies
			return "", err
		}
		return dest, nil
	}
	return "", errors.New("trop de fichiers portent déjà ce nom")
}

func copyFile(src, dest string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	st, err := in.Stat()
	if err != nil {
		return err
	}
	out, err := os.OpenFile(dest, os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		_ = os.Chtimes(dest, st.ModTime(), st.ModTime())
	}
	return err
}

// ── Fichiers déposés ─────────────────────────────────────────

var (
	videoExt = []string{".mp4", ".mkv", ".mov", ".webm", ".avi", ".m4v", ".wmv", ".flv", ".ts", ".mts", ".3gp"}
	audioExt = []string{".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".opus", ".wma"}
	heicExt  = []string{".heic", ".heif"}
	plainExt = []string{".jpg", ".jpeg", ".png"}
	pdfExt   = []string{".pdf"}
)

func is(name string, lists ...[]string) bool {
	return slices.Contains(slices.Concat(lists...), strings.ToLower(filepath.Ext(name)))
}

const (
	maxUpload = 30 << 30
	uploadAge = 3 * time.Hour // un fichier déposé mais jamais utilisé est effacé
)

// receive écrit le fichier envoyé par la page dans le dossier de travail.
func (m *Module) receive(name string, body io.Reader) (string, error) {
	name = filepath.Base(strings.ReplaceAll(name, `\`, "/"))
	if !is(name, videoExt, audioExt, heicExt, plainExt, pdfExt) {
		return "", errors.New("Hune ne sait pas lire ce type de fichier")
	}
	if err := os.MkdirAll(m.work, 0o700); err != nil {
		return "", err
	}
	id := newID()
	p := filepath.Join(m.work, "in-"+id+strings.ToLower(filepath.Ext(name)))
	f, err := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return "", err
	}
	_, err = io.Copy(f, body)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(p)
		return "", errors.New("le fichier n’a pas pu être copié (envoi coupé, ou plus de place sur le disque)")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	for k, u := range m.uploads {
		if time.Since(u.at) > uploadAge {
			_ = os.Remove(u.path)
			delete(m.uploads, k)
		}
	}
	m.uploads[id] = upload{name: name, path: p, at: time.Now()}
	return id, nil
}

// take retire les fichiers déposés de la liste et les confie à une tâche.
func (m *Module) take(ids []string, allowed ...[]string) ([]upload, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := []upload{}
	for i, id := range ids {
		u, ok := m.uploads[id]
		if !ok || slices.Contains(ids[:i], id) {
			return nil, errors.New("fichier introuvable : dépose-le à nouveau")
		}
		if !is(u.name, allowed...) {
			return nil, fmt.Errorf("« %s » ne va pas avec cet outil", u.name)
		}
		out = append(out, u)
	}
	for _, id := range ids {
		delete(m.uploads, id)
	}
	return out, nil
}

func stem(name string) string { return strings.TrimSuffix(name, filepath.Ext(name)) }

// ── Routes ───────────────────────────────────────────────────

func (m *Module) done(id string) (string, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		if j.ID == id && j.State == "done" && j.path != "" {
			return j.path, true
		}
	}
	return "", false
}

// Working dit si une tâche est en cours : redémarrer Hune la couperait.
func (m *Module) Working() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.ContainsFunc(m.jobs, func(j *Job) bool { return j.State == "running" })
}

// forget retire une tâche finie de la liste, sans toucher à son fichier. Déjà partie = rien à faire.
// Renvoie false si elle tourne encore : il faut d'abord l'annuler.
func (m *Module) forget(id string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	i := slices.IndexFunc(m.jobs, func(j *Job) bool { return j.ID == id })
	if i < 0 {
		return true
	}
	if m.jobs[i].State == "running" {
		return false
	}
	m.jobs = slices.Delete(m.jobs, i, i+1)
	return true
}

func reply(w http.ResponseWriter, v any, err error) {
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.JSON(w, v)
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/toolbox", func(w http.ResponseWriter, r *http.Request) { httpx.JSON(w, m.Overview()) })
	add("POST /api/toolbox/files", func(w http.ResponseWriter, r *http.Request) {
		id, err := m.receive(r.URL.Query().Get("name"), http.MaxBytesReader(w, r.Body, maxUpload))
		reply(w, map[string]string{"id": id}, err)
	})
	// Image déjà convertie par la page : il ne reste qu'à la ranger avec les autres résultats.
	add("POST /api/toolbox/save", func(w http.ResponseWriter, r *http.Request) {
		j, err := m.saveImage(r.URL.Query().Get("name"), r.URL.Query().Get("kind"), http.MaxBytesReader(w, r.Body, 200<<20))
		reply(w, j, err)
	})
	add("POST /api/toolbox/convert", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			File  string `json:"file"`
			To    string `json:"to"`
			Limit int    `json:"limit"` // en Mo, pour "discord"
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		j, err := m.convert(in.File, in.To, in.Limit)
		reply(w, j, err)
	})
	add("POST /api/toolbox/pdf", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Files []string `json:"files"`
			Pages string   `json:"pages"` // "" = tout assembler
		}
		if !httpx.Decode(w, r, 16<<10, &in) {
			return
		}
		j, err := m.pdf(in.Files, in.Pages)
		reply(w, j, err)
	})
	add("POST /api/toolbox/link", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			URL     string `json:"url"`
			Allowed bool   `json:"allowed"` // « c'est ma vidéo, ou j'ai le droit de la récupérer »
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		j, err := m.link(in.URL, in.Allowed)
		reply(w, j, err)
	})
	add("POST /api/toolbox/capture", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Delay int `json:"delay"` // secondes, le temps de montrer la bonne fenêtre
		}
		if !httpx.Decode(w, r, 256, &in) {
			return
		}
		j, err := m.Capture(time.Duration(min(max(in.Delay, 0), 10)) * time.Second)
		reply(w, j, err)
	})
	add("POST /api/toolbox/snip", func(w http.ResponseWriter, r *http.Request) {
		if err := m.Snip(); err != nil {
			httpx.Error(w, http.StatusNotImplemented, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/toolbox/jobs/{id}/{action}", func(w http.ResponseWriter, r *http.Request) {
		id, action := r.PathValue("id"), r.PathValue("action")
		if action == "cancel" {
			m.mu.Lock()
			for _, j := range m.jobs {
				if j.ID == id {
					j.cancel()
				}
			}
			m.mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
			return
		}
		path, ok := m.done(id)
		if _, err := os.Stat(path); !ok || err != nil {
			httpx.Error(w, http.StatusNotFound, "Ce fichier n’est plus dans le dossier.")
			return
		}
		err := errNotHere
		if m.deps.Local {
			switch action {
			case "open":
				err = reveal(path)
			case "copy":
				err = copyToClipboard(path)
			}
		}
		if err != nil {
			httpx.Error(w, http.StatusNotImplemented, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Croix de la liste : la tâche finie est oubliée, son fichier reste dans le dossier.
	add("DELETE /api/toolbox/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !m.forget(r.PathValue("id")) {
			httpx.Error(w, http.StatusConflict, "Cette tâche est encore en cours.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("GET /api/toolbox/jobs/{id}/file", func(w http.ResponseWriter, r *http.Request) {
		path, ok := m.done(r.PathValue("id"))
		f, err := os.Open(path)
		if !ok || err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Disposition", contentDisposition(filepath.Base(path)))
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, no-store")
		http.ServeContent(w, r, filepath.Base(path), st.ModTime(), f)
	})
	m.sortRoutes(add)
}

var errNotHere = errors.New("Possible seulement dans Hune sur ton PC Windows.")
