package home

import (
	"archive/zip"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Sauvegardes : l'agent copie un dossier dans une archive .zip datée, à la main ou
// toutes les N heures, et ne garde que les K dernières archives.
// C'est simple et lisible partout (double-clic pour ouvrir un .zip sous Windows).
// Pour un vrai serveur, un outil comme restic fera mieux plus tard (chiffrement, dédoublonnage).

// Job : une sauvegarde configurée et le résultat de son dernier passage.
type Job struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Source      string `json:"source"`      // dossier (ou fichier) à sauvegarder
	Destination string `json:"destination"` // dossier où ranger les .zip (disque externe, NAS…)
	EveryHours  int    `json:"everyHours"`  // 0 = seulement à la main
	Keep        int    `json:"keep"`        // nombre d'archives gardées

	LastRun     *time.Time `json:"lastRun"`
	LastStatus  string     `json:"lastStatus"` // "", "running", "success", "failed"
	LastError   string     `json:"lastError"`
	LastSize    int64      `json:"lastSizeBytes"`
	LastFile    string     `json:"lastFile"`
	LastSkipped int        `json:"lastSkipped"` // fichiers illisibles ignorés (verrouillés, droits…)
	NextRun     *time.Time `json:"nextRun"`
}

// JobInput : ce que l'interface envoie pour créer une sauvegarde.
type JobInput struct {
	Name        string `json:"name"`
	Source      string `json:"source"`
	Destination string `json:"destination"`
	EveryHours  int    `json:"everyHours"`
	Keep        int    `json:"keep"`
}

var ErrBusy = errors.New("backup already running")

// Backups garde la liste des sauvegardes dans un fichier JSON (backups.json).
type Backups struct {
	path    string
	onEvent func(job Job) // appelé après chaque passage (pour l'historique et les alertes)

	mu   sync.Mutex
	jobs []Job
}

// OpenBackups charge backups.json (absent = aucune sauvegarde).
func OpenBackups(path string, onEvent func(Job)) (*Backups, error) {
	b := &Backups{path: path, onEvent: onEvent, jobs: []Job{}}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return b, nil
	}
	if err != nil {
		return b, err
	}
	if err := json.Unmarshal(data, &b.jobs); err != nil {
		return b, fmt.Errorf("%s : %w", path, err)
	}
	for i := range b.jobs {
		if b.jobs[i].LastStatus == "running" { // l'agent s'est arrêté pendant une sauvegarde
			b.jobs[i].LastStatus, b.jobs[i].LastError = "failed", "interrompue (agent arrêté)"
		}
	}
	return b, nil
}

func (b *Backups) List() []Job {
	b.mu.Lock()
	defer b.mu.Unlock()
	out := append([]Job{}, b.jobs...)
	for i := range out {
		out[i].NextRun = nextRun(out[i])
	}
	return out
}

func nextRun(j Job) *time.Time {
	if j.EveryHours <= 0 {
		return nil
	}
	if j.LastRun == nil {
		t := time.Now().UTC()
		return &t
	}
	t := j.LastRun.Add(time.Duration(j.EveryHours) * time.Hour)
	return &t
}

// Validate vérifie et nettoie une demande de création.
func Validate(in JobInput) (JobInput, error) {
	in.Name = strings.TrimSpace(in.Name)
	in.Source = filepath.Clean(strings.TrimSpace(in.Source))
	in.Destination = filepath.Clean(strings.TrimSpace(in.Destination))
	if in.Name == "" || utf8.RuneCountInString(in.Name) > 60 {
		return in, errors.New("le nom doit faire entre 1 et 60 caractères")
	}
	if !filepath.IsAbs(in.Source) || !filepath.IsAbs(in.Destination) {
		return in, errors.New("indique des chemins complets (ex. C:\\Users\\moi\\Documents)")
	}
	if _, err := os.Stat(in.Source); err != nil {
		return in, errors.New("le dossier à sauvegarder est introuvable")
	}
	if inside(in.Destination, in.Source) {
		return in, errors.New("la destination ne peut pas être dans le dossier sauvegardé (l'archive se copierait elle-même)")
	}
	if in.EveryHours < 0 || in.EveryHours > 24*30 {
		return in, errors.New("la fréquence doit être entre 0 (manuel) et 720 heures")
	}
	if in.Keep == 0 {
		in.Keep = 5
	}
	if in.Keep < 1 || in.Keep > 100 {
		return in, errors.New("on garde entre 1 et 100 archives")
	}
	return in, nil
}

// inside dit si path est égal à dir ou rangé dedans.
func inside(path, dir string) bool {
	rel, err := filepath.Rel(dir, path)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func (b *Backups) Add(in JobInput) (Job, error) {
	in, err := Validate(in)
	if err != nil {
		return Job{}, err
	}
	id := make([]byte, 6)
	_, _ = rand.Read(id)
	j := Job{ID: hex.EncodeToString(id), Name: in.Name, Source: in.Source, Destination: in.Destination, EveryHours: in.EveryHours, Keep: in.Keep}
	b.mu.Lock()
	defer b.mu.Unlock()
	b.jobs = append(b.jobs, j)
	return j, b.saveLocked()
}

// Remove oublie la sauvegarde (les archives déjà faites restent sur le disque).
func (b *Backups) Remove(id string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	for i, j := range b.jobs {
		if j.ID == id {
			b.jobs = append(b.jobs[:i], b.jobs[i+1:]...)
			_ = b.saveLocked()
			return true
		}
	}
	return false
}

func (b *Backups) saveLocked() error {
	data, _ := json.MarshalIndent(b.jobs, "", "  ")
	if err := os.MkdirAll(filepath.Dir(b.path), 0o700); err != nil {
		return err
	}
	return safefile.Write(b.path, data, 0o600)
}

// Start lance la sauvegarde en arrière-plan. Renvoie false si l'id est inconnu.
func (b *Backups) Start(ctx context.Context, id string) (bool, error) {
	b.mu.Lock()
	idx := -1
	for i := range b.jobs {
		if b.jobs[i].ID == id {
			idx = i
		}
	}
	if idx < 0 {
		b.mu.Unlock()
		return false, nil
	}
	if b.jobs[idx].LastStatus == "running" {
		b.mu.Unlock()
		return true, ErrBusy
	}
	b.jobs[idx].LastStatus, b.jobs[idx].LastError = "running", ""
	job := b.jobs[idx]
	b.mu.Unlock()

	go func() {
		started := time.Now().UTC()
		file, size, skipped, err := RunJob(ctx, job, started)
		b.mu.Lock()
		for i := range b.jobs {
			if b.jobs[i].ID != id {
				continue
			}
			j := &b.jobs[i]
			j.LastRun, j.LastSkipped = &started, skipped
			if err != nil {
				j.LastStatus, j.LastError = "failed", err.Error()
			} else {
				j.LastStatus, j.LastError, j.LastSize, j.LastFile = "success", "", size, file
			}
			job = *j
		}
		_ = b.saveLocked()
		b.mu.Unlock()
		if b.onEvent != nil {
			b.onEvent(job)
		}
	}()
	return true, nil
}

// Schedule lance les sauvegardes dont l'heure est venue (vérifie chaque minute).
func (b *Backups) Schedule(ctx context.Context) {
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		now := time.Now()
		for _, j := range b.List() {
			if j.NextRun != nil && !now.Before(*j.NextRun) && j.LastStatus != "running" {
				if _, err := b.Start(ctx, j.ID); err != nil && !errors.Is(err, ErrBusy) {
					log.Printf("sauvegarde %s : %v", j.Name, err)
				}
			}
		}
	}
}

var unsafeChars = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)

// archivePrefix : début du nom des archives d'une sauvegarde, ex. "photos-3fa2c1-".
func archivePrefix(j Job) string {
	slug := strings.Trim(unsafeChars.ReplaceAllString(strings.ToLower(j.Name), "-"), "-")
	if slug == "" {
		slug = "sauvegarde"
	}
	return slug + "-" + j.ID + "-"
}

// RunJob crée l'archive puis supprime les plus anciennes au-delà de Keep.
// Renvoie le nom du fichier créé, sa taille et le nombre de fichiers ignorés.
//
// Une sauvegarde vide est un échec, et rien n'est alors supprimé : un disque débranché ou un
// dossier renommé ne doit jamais faire disparaître les bonnes archives.
func RunJob(ctx context.Context, j Job, at time.Time) (string, int64, int, error) {
	if _, err := os.Stat(j.Source); err != nil {
		return "", 0, 0, errors.New("le dossier à sauvegarder est introuvable (disque débranché, dossier déplacé ou renommé ?)")
	}
	if err := os.MkdirAll(j.Destination, 0o700); err != nil {
		return "", 0, 0, fmt.Errorf("destination inaccessible : %v", err)
	}
	removeUnfinished(j)
	name := archivePrefix(j) + at.Local().Format("20060102-150405") + ".zip"
	final := filepath.Join(j.Destination, name)
	tmp := final + ".part" // renommé à la fin : jamais d'archive à moitié écrite avec le bon nom
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return "", 0, 0, fmt.Errorf("impossible de créer l'archive : %v", err)
	}
	written, skipped, err := writeZip(ctx, f, j.Source)
	if err == nil && written == 0 {
		err = errors.New("aucun fichier n'a pu être copié : le dossier est vide ou illisible")
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(tmp)
		return "", 0, skipped, err
	}
	if err := os.Rename(tmp, final); err != nil {
		os.Remove(tmp)
		return "", 0, skipped, err
	}
	st, _ := os.Stat(final)
	prune(j)
	return name, st.Size(), skipped, nil
}

// writeZip copie source dans l'archive. Renvoie le nombre de fichiers copiés et le nombre
// de fichiers ignorés. Seule une erreur d'écriture (disque plein…) arrête tout.
func writeZip(ctx context.Context, w io.Writer, source string) (written, skipped int, err error) {
	// Le dossier choisi est peut-être un raccourci du système vers un autre (lien, jonction) :
	// WalkDir ne le suivrait pas. L'archive garde le nom que l'utilisateur connaît.
	root := source
	if real, err := filepath.EvalSymlinks(source); err == nil {
		root = real
	}
	name := filepath.Base(source)
	if name == string(filepath.Separator) { // un disque entier (D:\) n'a pas de nom
		name = ""
	}
	var self os.FileInfo // l'archive elle-même : si elle est dans le dossier copié, elle grossirait sans fin
	if f, ok := w.(*os.File); ok {
		self, _ = f.Stat()
	}
	zw := zip.NewWriter(w)
	buf := make([]byte, 256<<10)
	err = filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err != nil {
			skipped++
			if d != nil && d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil // dossiers (créés implicitement), liens, fichiers spéciaux
		}
		info, err := d.Info()
		if err != nil {
			skipped++
			return nil
		}
		if self != nil && os.SameFile(self, info) {
			return nil
		}
		src, err := os.Open(path)
		if err != nil {
			skipped++ // fichier verrouillé (Outlook, base ouverte…) ou sans droits
			return nil
		}
		defer src.Close()
		// Le début est lu avant d'inscrire le fichier : une zone verrouillée (base ouverte)
		// laisse le fichier de côté, sans arrêter la sauvegarde.
		n, rerr := io.ReadFull(src, buf)
		if rerr != nil && rerr != io.EOF && rerr != io.ErrUnexpectedEOF {
			skipped++
			return nil
		}
		rel, _ := filepath.Rel(root, path)
		hdr, err := zip.FileInfoHeader(info)
		if err != nil {
			return err
		}
		hdr.Name, hdr.Method = strings.TrimPrefix(filepath.ToSlash(filepath.Join(name, rel)), "/"), zip.Deflate
		dst, err := zw.CreateHeader(hdr)
		if err != nil {
			return err
		}
		for {
			if _, err := dst.Write(buf[:n]); err != nil {
				return fmt.Errorf("écriture de l'archive : %v", err)
			}
			if rerr != nil { // fin du fichier
				break
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if n, rerr = src.Read(buf); rerr != nil && rerr != io.EOF {
				skipped++ // illisible en cours de route : le début seul est dans l'archive
				return nil
			}
		}
		written++
		return nil
	})
	if cerr := zw.Close(); err == nil {
		err = cerr
	}
	return written, skipped, err
}

// removeUnfinished efface les archives restées à moitié écrites (Hune fermé en pleine sauvegarde).
func removeUnfinished(j Job) {
	entries, err := os.ReadDir(j.Destination)
	if err != nil {
		return
	}
	for _, e := range entries {
		if !e.IsDir() && strings.HasPrefix(e.Name(), archivePrefix(j)) && strings.HasSuffix(e.Name(), ".zip.part") {
			_ = os.Remove(filepath.Join(j.Destination, e.Name()))
		}
	}
}

// prune ne touche qu'aux archives de CETTE sauvegarde (même préfixe, extension .zip).
func prune(j Job) {
	entries, err := os.ReadDir(j.Destination)
	if err != nil {
		return
	}
	prefix := archivePrefix(j)
	var mine []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasPrefix(e.Name(), prefix) && strings.HasSuffix(e.Name(), ".zip") {
			mine = append(mine, e.Name())
		}
	}
	sort.Strings(mine) // la date dans le nom trie du plus ancien au plus récent
	for len(mine) > j.Keep {
		_ = os.Remove(filepath.Join(j.Destination, mine[0]))
		mine = mine[1:]
	}
}
