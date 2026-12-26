// Package editor : HUNE Editor, l'éditeur des VOD Twitch et des enregistrements OBS.
//
// On choisit une vidéo (une VOD de sa chaîne, téléchargée par yt-dlp, ou un fichier du
// dossier d'enregistrements d'OBS), on pose les morceaux à garder, on ajoute une musique
// si on veut, et ffmpeg fabrique un .mp4 dans le dossier d'export.
package editor

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Vod : une rediffusion de la chaîne, fournie par HUNE Studio (branchement dans cmd/hune).
type Vod struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	URL             string    `json:"url"`
	ThumbnailURL    string    `json:"thumbnailUrl"`
	DurationSeconds int       `json:"durationSeconds"`
	CreatedAt       time.Time `json:"createdAt"`
}

// Settings : rangé dans editor.json. Dossiers vides = dossiers par défaut.
type Settings struct {
	RecordingsDir string `json:"recordingsDir"` // enregistrements d'OBS
	MusicDir      string `json:"musicDir"`
	OutputDir     string `json:"outputDir"` // vidéos fabriquées
}

// Media : un fichier vidéo ou audio que l'éditeur peut ouvrir.
// L'id dit où il est rangé : "vod/123.mp4", "rec/partie.mkv", "music/x.mp3", "out/montage.mp4".
type Media struct {
	ID      string    `json:"id"`
	Name    string    `json:"name"`
	SizeMB  float64   `json:"sizeMb"`
	ModTime time.Time `json:"modTime"`
}

// VodItem : une VOD de la chaîne et son état sur le PC.
type VodItem struct {
	Vod
	Media *Media `json:"media"` // déjà téléchargée, sinon null
}

// Job : un téléchargement ou un export en cours (ou fini).
type Job struct {
	ID       string    `json:"id"`
	Kind     string    `json:"kind"` // "download", "export", "captions", "upload"
	Title    string    `json:"title"`
	Target   string    `json:"target"` // id de la VOD ou du fichier produit
	State    string    `json:"state"`  // "running", "done", "error"
	Step     string    `json:"step"`   // ce qui se passe, en clair
	Progress float64   `json:"progress"`
	Error    string    `json:"error"`
	Started  time.Time `json:"started"`
	Link     string    `json:"link"` // adresse de la vidéo publiée (envoi YouTube)
	cancel   context.CancelFunc
}

type Tools struct {
	Ytdlp   bool `json:"ytdlp"`
	FFmpeg  bool `json:"ffmpeg"`
	Whisper bool `json:"whisper"`
}

// Overview : ce que renvoie GET /api/editor.
type Overview struct {
	Settings   Settings  `json:"settings"`
	Dirs       Settings  `json:"dirs"` // dossiers réellement utilisés
	Tools      Tools     `json:"tools"`
	Vods       []VodItem `json:"vods"`
	Recordings []Media   `json:"recordings"`
	Music      []Media   `json:"music"`
	Exports    []Media   `json:"exports"`
	Jobs       []Job     `json:"jobs"`
}

type Module struct {
	Fonts fs.FS // les polices des textes (web/dist/fonts, embarquées dans le binaire)

	// OnUpload est appelé à la fin d'un envoi sur YouTube ou TikTok, sauf s'il est annulé.
	OnUpload func(UploadResult)
	// OnDone est appelé quand une tâche a réussi (« download », « export », « captions », « upload »).
	OnDone func(kind string)

	path     string // editor.json
	vodDir   string // VOD téléchargées
	toolsDir string
	vods     func(context.Context) []Vod

	mu          sync.Mutex
	s           Settings
	jobs        []*Job
	tickets     map[string]ticket
	results     map[string][]Caption // sous-titres écrits par chaque tâche « captions »
	pub         *Publisher           // comptes YouTube et TikTok (publish.go)
	streams     map[string]stream    // adresses de lecture des VOD, données par yt-dlp
	exporting   map[string]bool      // vidéos en cours de fabrication
	exportStart sync.Mutex
	install     sync.Mutex // une seule installation d'outil à la fois
}

type ticket struct {
	path    string // fichier sur le PC
	base    string // ou adresse du dossier d'une VOD Twitch en streaming (…/720p60/)
	expires time.Time
}

// New : settingsPath = editor.json ; les VOD vont dans editor/vods et les outils dans tools/.
func New(settingsPath string, vods func(context.Context) []Vod) *Module {
	dir := filepath.Dir(settingsPath)
	m := &Module{path: settingsPath, vodDir: filepath.Join(dir, "editor", "vods"), toolsDir: filepath.Join(dir, "tools"),
		vods: vods, tickets: map[string]ticket{}, streams: map[string]stream{}, exporting: map[string]bool{}, results: map[string][]Caption{}, pub: newPublisher(filepath.Join(dir, "publish.json"))}
	if b, err := os.ReadFile(settingsPath); err == nil {
		_ = json.Unmarshal(b, &m.s)
	}
	return m
}

func isDir(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.IsDir()
}

func home(sub ...string) string {
	h, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(append([]string{h}, sub...)...)
}

// dirs : dossiers choisis, ou par défaut Vidéos, Musique et Vidéos\Hune.
func (m *Module) dirs() Settings {
	m.mu.Lock()
	s := m.s
	m.mu.Unlock()
	if s.RecordingsDir == "" {
		s.RecordingsDir = userDir("Videos")
	}
	if s.MusicDir == "" {
		s.MusicDir = userDir("Music")
	}
	if s.OutputDir == "" {
		s.OutputDir = filepath.Join(userDir("Videos"), "Hune")
		// Hune y rangeait ses vidéos même quand Windows avait déplacé le dossier Vidéos.
		if old := home("Videos", "Hune"); !isDir(s.OutputDir) && isDir(old) {
			s.OutputDir = old
		}
	}
	return s
}

var (
	videoExt = []string{".mp4", ".mkv", ".mov", ".webm"}
	audioExt = []string{".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"}
)

// list renvoie les fichiers du dossier (sans les sous-dossiers), les plus récents d'abord.
func list(dir, prefix string, exts []string) []Media {
	out := []Media{}
	entries, err := os.ReadDir(dir)
	if err != nil || dir == "" {
		return out
	}
	for _, e := range entries {
		if e.IsDir() || !slices.Contains(exts, strings.ToLower(filepath.Ext(e.Name()))) {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, Media{ID: prefix + "/" + e.Name(), Name: e.Name(), SizeMB: float64(info.Size()) / (1 << 20), ModTime: info.ModTime()})
	}
	slices.SortFunc(out, func(a, b Media) int { return b.ModTime.Compare(a.ModTime) })
	if len(out) > 200 {
		out = out[:200]
	}
	return out
}

// resolve transforme un id de fichier en chemin, en refusant tout ce qui sortirait du dossier.
func (m *Module) resolve(id string) (string, error) {
	kind, name, ok := strings.Cut(id, "/")
	if !ok || name == "" || name != filepath.Base(name) || strings.ContainsAny(name, `/\:`) || name == "." || name == ".." {
		return "", errors.New("fichier inconnu")
	}
	d := m.dirs()
	var dir string
	var exts []string
	switch kind {
	case "vod":
		dir, exts = m.vodDir, videoExt
	case "rec":
		dir, exts = d.RecordingsDir, videoExt
	case "out":
		dir, exts = d.OutputDir, videoExt
	case "music":
		dir, exts = d.MusicDir, audioExt
	default:
		return "", errors.New("fichier inconnu")
	}
	if dir == "" || !slices.Contains(exts, strings.ToLower(filepath.Ext(name))) {
		return "", errors.New("fichier inconnu")
	}
	p := filepath.Join(dir, name)
	if _, err := os.Stat(p); err != nil {
		return "", errors.New("fichier introuvable")
	}
	return p, nil
}

func (m *Module) Overview(ctx context.Context) Overview {
	d := m.dirs()
	m.mu.Lock()
	ov := Overview{Settings: m.s, Dirs: d, Jobs: []Job{}}
	for _, j := range m.jobs {
		ov.Jobs = append(ov.Jobs, *j)
	}
	m.mu.Unlock()
	ov.Tools = Tools{Ytdlp: found(m.toolsDir, "yt-dlp") != "", FFmpeg: found(m.toolsDir, "ffmpeg") != "", Whisper: whisperCLI(m.toolsDir) != ""}
	local := map[string]Media{}
	for _, f := range list(m.vodDir, "vod", videoExt) {
		local[strings.TrimSuffix(f.Name, filepath.Ext(f.Name))] = f
	}
	ov.Vods = []VodItem{}
	if m.vods != nil {
		for _, v := range m.vods(ctx) {
			it := VodItem{Vod: v}
			if f, ok := local[v.ID]; ok {
				it.Media = &f
			}
			ov.Vods = append(ov.Vods, it)
		}
	}
	ov.Recordings = list(d.RecordingsDir, "rec", videoExt)
	ov.Music = list(d.MusicDir, "music", audioExt)
	ov.Exports = list(d.OutputDir, "out", videoExt)
	return ov
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// startJob ajoute une tâche et la lance en arrière-plan (on garde les 20 dernières).
func (m *Module) startJob(kind, title, target string, run func(ctx context.Context, j *Job) error) *Job {
	ctx, cancel := context.WithCancel(context.Background())
	j := &Job{ID: newID()[:12], Kind: kind, Title: title, Target: target, State: "running", Started: time.Now(), cancel: cancel}
	m.mu.Lock()
	m.jobs = append([]*Job{j}, m.jobs...)
	for i := len(m.jobs) - 1; i >= 0 && len(m.jobs) > 20; i-- { // jamais une tâche encore en cours
		if m.jobs[i].State != "running" {
			delete(m.results, m.jobs[i].ID)
			m.jobs = slices.Delete(m.jobs, i, i+1)
		}
	}
	m.mu.Unlock()
	go func() {
		defer cancel()
		err := run(ctx, j)
		if err == nil && ctx.Err() == nil && m.OnDone != nil {
			m.OnDone(kind)
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		switch {
		case errors.Is(ctx.Err(), context.Canceled):
			j.State, j.Error = "error", "annulé"
		case err != nil:
			j.State, j.Error = "error", err.Error()
		default:
			j.State, j.Progress, j.Step = "done", 1, "terminé"
		}
	}()
	return j
}

// snapshot : la tâche telle qu'elle est maintenant, pour l'envoyer à la page pendant qu'elle avance.
func (m *Module) snapshot(j *Job) Job {
	m.mu.Lock()
	defer m.mu.Unlock()
	return *j
}

// forget retire une tâche finie de la liste, sans toucher aux vidéos. Déjà partie = rien à faire.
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
	delete(m.results, id)
	m.jobs = slices.Delete(m.jobs, i, i+1)
	return true
}

func (m *Module) update(j *Job, step string, progress float64) {
	if j == nil {
		return
	}
	m.mu.Lock()
	if step != "" {
		j.Step = step
	}
	if progress >= 0 {
		j.Progress = min(progress, 1)
	}
	m.mu.Unlock()
}

// Working dit si une tâche est en cours : redémarrer Hune la couperait.
func (m *Module) Working() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.ContainsFunc(m.jobs, func(j *Job) bool { return j.State == "running" })
}

func (m *Module) running(kind, target string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, j := range m.jobs {
		if j.State == "running" && j.Kind == kind && j.Target == target {
			return true
		}
	}
	return false
}

// tool renvoie le chemin de yt-dlp, de ffmpeg ou de deno, et l'installe s'il manque.
func (m *Module) tool(ctx context.Context, j *Job, name string) (string, error) {
	if p := found(m.toolsDir, name); p != "" {
		return p, nil
	}
	m.install.Lock()
	defer m.install.Unlock()
	if p := found(m.toolsDir, name); p != "" {
		return p, nil
	}
	m.update(j, "installation de "+name+" (une seule fois)…", -1)
	var p string
	var err error
	switch name {
	case "yt-dlp":
		p, err = installYtdlp(ctx, m.toolsDir)
	case "deno":
		p, err = installDeno(ctx, m.toolsDir)
	default:
		p, err = installFFmpeg(ctx, m.toolsDir)
	}
	if err != nil {
		return "", fmt.Errorf("%s : %w", name, err)
	}
	return p, nil
}

// runTool lance l'outil et passe chaque ligne de sa sortie à line.
// Les dernières lignes d'erreur sont gardées pour expliquer un échec.
func runTool(ctx context.Context, exe string, args []string, line func(string)) error {
	return runToolIn(ctx, "", exe, args, line)
}

// runToolIn : pareil, lancé depuis le dossier dir.
func runToolIn(ctx context.Context, dir, exe string, args []string, line func(string)) error {
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.Dir = dir
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var tail tailBuffer
	cmd.Stderr = &tail
	if err := cmd.Start(); err != nil {
		return err
	}
	sc := bufio.NewScanner(stdout)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	for sc.Scan() {
		line(sc.Text())
	}
	_, _ = io.Copy(io.Discard, stdout)
	if err := cmd.Wait(); err != nil {
		if msg := tail.last(); msg != "" {
			return errors.New(msg)
		}
		return err
	}
	return nil
}

// tailBuffer garde la fin de la sortie d'erreur (2 Ko).
type tailBuffer struct {
	mu  sync.Mutex
	buf []byte
}

func (t *tailBuffer) Write(p []byte) (int, error) {
	t.mu.Lock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > 2048 {
		t.buf = t.buf[len(t.buf)-2048:]
	}
	t.mu.Unlock()
	return len(p), nil
}

func (t *tailBuffer) last() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	lines := strings.Split(strings.TrimSpace(string(t.buf)), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}

// download : récupère la VOD id avec yt-dlp, en .mp4.
func (m *Module) download(id, title, quality string) (*Job, error) {
	if !vodID.MatchString(id) {
		return nil, errors.New("VOD inconnue")
	}
	if !ValidQuality(quality) {
		return nil, errors.New("qualité inconnue")
	}
	if m.running("download", id) {
		return nil, errors.New("téléchargement déjà en cours")
	}
	return m.startJob("download", title, id, func(ctx context.Context, j *Job) error {
		ytdlp, err := m.ytdlp(ctx, j)
		if err != nil {
			return err
		}
		ffmpeg, err := m.tool(ctx, j, "ffmpeg")
		if err != nil {
			return err
		}
		if err := os.MkdirAll(m.vodDir, 0o700); err != nil {
			return err
		}
		m.update(j, "téléchargement depuis Twitch…", 0)
		return runTool(ctx, ytdlp, ytdlpArgs(id, m.vodDir, ffmpeg, quality), func(l string) {
			if p, ok := ytdlpProgress(l); ok {
				m.update(j, "", p*0.98)
			} else if strings.Contains(l, "[VideoRemuxer]") || strings.Contains(l, "[FixupM3u8]") {
				m.update(j, "conversion en .mp4…", 0.98)
			}
		})
	}), nil
}

// ExportInput : ce que la page envoie pour fabriquer la vidéo.
type ExportInput struct {
	Source      string        `json:"source"` // id du fichier ("vod/…", "rec/…")
	Segments    []Segment     `json:"segments"`
	VideoVolume float64       `json:"videoVolume"`
	Music       string        `json:"music"` // id "music/…", ou ""
	MusicVolume float64       `json:"musicVolume"`
	Texts       []Text        `json:"texts"`
	Transition  string        `json:"transition"`    // "none", "fade", "black"… (transition.go)
	TransDur    float64       `json:"transitionDur"` // en secondes
	FadeEdges   bool          `json:"fadeEdges"`     // fondu au noir au début et à la fin
	Format      string        `json:"format"`        // "landscape", "vertical", "square", "portrait"
	Reframe     string        `json:"reframe"`       // "center", "blur", "facecam", "auto"
	Cam         *Rect         `json:"cam"`
	Crop        *Rect         `json:"crop"`
	Voice       bool          `json:"voice"`
	Captions    []Caption     `json:"captions"`
	CapStyle    *CaptionStyle `json:"captionStyle"`
	Name        string        `json:"name"`
}

// unfinished : fin du nom d'une vidéo en cours de fabrication. Elle ne prend son vrai nom qu'une
// fois entière : une vidéo coupée en route n'apparaît jamais dans la liste.
const unfinished = ".hune-part"

var reservedName = regexp.MustCompile(`(?i)^(con|prn|aux|nul|(com|lpt)[0-9])(\.|$)`)

// cleanUnfinished efface les vidéos restées en route (Hune fermé pendant un export).
func (m *Module) cleanUnfinished(dir string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	entries, _ := os.ReadDir(dir)
	for _, e := range entries {
		name, ours := strings.CutSuffix(e.Name(), unfinished)
		if ours && !e.IsDir() && !m.exporting[name] {
			_ = os.Remove(filepath.Join(dir, e.Name()))
		}
	}
}

// outputName : un nom de fichier sûr, sans écraser un export existant ni celui d'un autre export.
func outputName(dir, name string) (string, error) {
	clean := strings.Map(func(r rune) rune {
		if strings.ContainsRune(`<>:"/\|?*`, r) || r < 32 {
			return '-'
		}
		return r
	}, strings.TrimSpace(name))
	if len([]rune(clean)) > 80 {
		clean = string([]rune(clean)[:80])
	}
	clean = strings.Trim(clean, ". ")
	// CON, NUL, COM1… sont réservés par Windows, quelle que soit l'extension.
	if clean == "" || reservedName.MatchString(clean) {
		clean = "montage-" + time.Now().Format("2006-01-02-1504")
	}
	out := clean + ".mp4"
	for i := 2; ; i++ {
		// Le nom est réservé tout de suite : deux exports lancés ensemble sous le même nom
		// écriraient sinon dans le même fichier.
		f, err := os.OpenFile(filepath.Join(dir, out+unfinished), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			f.Close()
			if _, err := os.Stat(filepath.Join(dir, out)); errors.Is(err, os.ErrNotExist) {
				return out, nil
			}
			os.Remove(filepath.Join(dir, out+unfinished))
		} else if !errors.Is(err, os.ErrExist) {
			return "", fmt.Errorf("impossible d'écrire dans %s", dir)
		}
		out = fmt.Sprintf("%s (%d).mp4", clean, i)
	}
}

func (m *Module) export(in ExportInput) (*Job, error) {
	// VOD lue en streaming : ffmpeg ira chercher sur Twitch seulement les morceaux choisis.
	vod, remote := strings.CutPrefix(in.Source, "twitch/")
	var src string
	if remote {
		if !vodID.MatchString(vod) {
			return nil, errors.New("VOD inconnue")
		}
	} else {
		var err error
		src, err = m.resolve(in.Source)
		if err != nil || strings.HasPrefix(in.Source, "music/") {
			return nil, errors.New("vidéo introuvable")
		}
	}
	plan := ExportPlan{Source: src, Segments: in.Segments, VideoVolume: in.VideoVolume, Texts: in.Texts,
		Transition: in.Transition, TransitionDur: in.TransDur, FadeEdges: in.FadeEdges, Captions: in.Captions, CaptionStyle: in.CapStyle,
		Format: in.Format, Reframe: in.Reframe, Cam: in.Cam, Crop: in.Crop, Voice: in.Voice}
	if len(plan.Captions) == 0 {
		plan.CaptionStyle = nil
	}
	if in.Music != "" {
		mp, err := m.resolve(in.Music)
		if err != nil || !strings.HasPrefix(in.Music, "music/") {
			return nil, errors.New("musique introuvable")
		}
		plan.Music = &Music{Path: mp, Volume: in.MusicVolume}
	}
	if err := plan.Validate(); err != nil {
		return nil, err
	}
	out := m.dirs().OutputDir
	if err := os.MkdirAll(out, 0o755); err != nil {
		return nil, err
	}
	m.exportStart.Lock() // le nom choisi est noté avant qu'un autre export ne fasse le ménage
	m.cleanUnfinished(out)
	name, err := outputName(out, in.Name)
	if err != nil {
		m.exportStart.Unlock()
		return nil, err
	}
	m.mu.Lock()
	m.exporting[name] = true
	m.mu.Unlock()
	m.exportStart.Unlock()
	final := filepath.Join(out, name)
	plan.Output = final + unfinished
	total := plan.Duration()
	return m.startJob("export", strings.TrimSuffix(name, ".mp4"), "out/"+name, func(ctx context.Context, j *Job) (err error) {
		defer func() {
			if err == nil {
				err = os.Rename(plan.Output, final)
			}
			if err != nil {
				os.Remove(plan.Output)
			}
			m.mu.Lock()
			delete(m.exporting, name)
			m.mu.Unlock()
		}()
		ffmpeg, err := m.tool(ctx, j, "ffmpeg")
		if err != nil {
			return err
		}
		if remote {
			m.update(j, "adresse de la VOD sur Twitch…", 0)
			if plan.Source, err = m.streamURL(ctx, j, vod, false); err != nil {
				return err
			}
			m.update(j, "récupération des morceaux sur Twitch et fabrication…", 0)
		} else {
			plan.Silent = !hasSound(ctx, ffmpeg, plan.Source)
			m.update(j, "fabrication de la vidéo…", 0)
		}
		if plan.framed() && plan.Reframe == "auto" {
			m.update(j, "l'IA repère l'action pour cadrer…", 0)
			frames, starts, err := analyzeMotion(ctx, ffmpeg, plan.Source, plan.Segments)
			if err != nil {
				return err
			}
			plan.reframe = plan.reframeCmds(smoothPath(motionTargets(frames), starts))
			m.update(j, "fabrication de la vidéo…", 0)
		}
		work, err := m.workDir(plan)
		if err != nil {
			return err
		}
		defer os.RemoveAll(work)
		return runToolIn(ctx, work, ffmpeg, plan.Args(), func(l string) {
			if s, ok := ffmpegProgress(l); ok && total > 0 {
				m.update(j, "", s/total)
			}
		})
	}), nil
}

var soundStream = regexp.MustCompile(`Stream #\d+:\d+.*: Audio: `)

// hasSound : la vidéo a-t-elle une piste son ? Un enregistrement d'écran n'en a pas toujours.
func hasSound(ctx context.Context, ffmpeg, src string) bool {
	cmd := exec.CommandContext(ctx, ffmpeg, "-hide_banner", "-i", src)
	hideWindow(cmd)
	out, _ := cmd.CombinedOutput() // toujours une erreur : aucune sortie n'est demandée
	return soundStream.Match(out) || !strings.Contains(string(out), "Stream #")
}

// workDir prépare le dossier de travail de ffmpeg : le fichier des textes et ses polices.
func (m *Module) workDir(p ExportPlan) (string, error) {
	dir, err := os.MkdirTemp("", "hune-export-")
	if err != nil {
		return "", err
	}
	for name, b := range map[string][]byte{voiceFile: voiceModel, reframeFile: []byte(p.reframe)} {
		if (name == voiceFile && !p.Voice) || (name == reframeFile && p.reframe == "") {
			continue
		}
		if err := os.WriteFile(filepath.Join(dir, name), b, 0o600); err != nil {
			os.RemoveAll(dir)
			return "", err
		}
	}
	ass := p.ASS()
	if ass == "" {
		return dir, nil
	}
	if err := os.WriteFile(filepath.Join(dir, assFile), []byte(ass), 0o600); err != nil {
		os.RemoveAll(dir)
		return "", err
	}
	if err := os.Mkdir(filepath.Join(dir, fontsDir), 0o700); err != nil {
		os.RemoveAll(dir)
		return "", err
	}
	for _, f := range p.usedFonts() {
		var b []byte
		if m.Fonts != nil {
			b, err = fs.ReadFile(m.Fonts, f)
		}
		if m.Fonts == nil || err != nil {
			os.RemoveAll(dir)
			return "", errNoFonts
		}
		if err := os.WriteFile(filepath.Join(dir, fontsDir, f), b, 0o600); err != nil {
			os.RemoveAll(dir)
			return "", err
		}
	}
	return dir, nil
}

// play crée un lien de lecture temporaire : la balise <video> ne sait pas envoyer le jeton,
// alors la page demande d'abord (avec le jeton) un ticket aléatoire valable 12 h pour ce fichier.
func (m *Module) play(ctx context.Context, id string) (string, error) {
	var tk ticket
	file := ""
	if vod, ok := strings.CutPrefix(id, "twitch/"); ok {
		if !vodID.MatchString(vod) {
			return "", errors.New("VOD inconnue")
		}
		u, err := m.streamURL(ctx, nil, vod, true)
		if err != nil {
			return "", err
		}
		i := strings.LastIndex(u, "/")
		tk.base, file = u[:i+1], u[i+1:]
		if !hlsFile.MatchString(file) {
			return "", errors.New("adresse de lecture inattendue")
		}
	} else {
		p, err := m.resolve(id)
		if err != nil {
			return "", err
		}
		tk.path = p
	}
	t := newID() + newID()
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	for k, v := range m.tickets {
		if now.After(v.expires) {
			delete(m.tickets, k)
		}
	}
	tk.expires = now.Add(12 * time.Hour)
	m.tickets[t] = tk
	if tk.base != "" {
		return "/api/editor/hls/" + t + "/" + file, nil
	}
	return "/api/editor/stream/" + t, nil
}

func (m *Module) save(s Settings) error {
	for _, d := range []string{s.RecordingsDir, s.MusicDir, s.OutputDir} {
		if d != "" && !filepath.IsAbs(d) {
			return fmt.Errorf("%s : indique un chemin complet (ex. C:\\Users\\toi\\Videos)", d)
		}
	}
	b, _ := json.MarshalIndent(s, "", "  ")
	if err := os.MkdirAll(filepath.Dir(m.path), 0o700); err != nil {
		return err
	}
	if err := safefile.Write(m.path, b, 0o600); err != nil {
		return err
	}
	m.mu.Lock()
	m.s = s
	m.mu.Unlock()
	return nil
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/editor", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview(r.Context()))
	})
	m.publishRoutes(add)
	add("PUT /api/editor/settings", func(w http.ResponseWriter, r *http.Request) {
		var s Settings
		if !httpx.Decode(w, r, 4096, &s) {
			return
		}
		if err := m.save(Settings{RecordingsDir: strings.TrimSpace(s.RecordingsDir), MusicDir: strings.TrimSpace(s.MusicDir), OutputDir: strings.TrimSpace(s.OutputDir)}); err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/editor/download", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID      string `json:"id"`
			Title   string `json:"title"`
			Quality string `json:"quality"` // "source", "1080", "720", "480"
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		j, err := m.download(in.ID, in.Title, in.Quality)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, m.snapshot(j))
	})
	add("POST /api/editor/export", func(w http.ResponseWriter, r *http.Request) {
		var in ExportInput
		if !httpx.Decode(w, r, 4<<20, &in) { // les sous-titres d'une longue vidéo pèsent quelques centaines de Ko
			return
		}
		j, err := m.export(in)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, m.snapshot(j))
	})
	add("POST /api/editor/captions", func(w http.ResponseWriter, r *http.Request) {
		var in CaptionInput
		if !httpx.Decode(w, r, 64<<10, &in) {
			return
		}
		j, err := m.captions(in)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, m.snapshot(j))
	})
	add("GET /api/editor/jobs/{id}/captions", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		caps, ok := m.results[r.PathValue("id")]
		m.mu.Unlock()
		if !ok {
			httpx.Error(w, http.StatusNotFound, "sous-titres introuvables")
			return
		}
		httpx.Raw(w, caps) // les paroles de l'utilisateur
	})
	add("POST /api/editor/jobs/{id}/cancel", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		defer m.mu.Unlock()
		for _, j := range m.jobs {
			if j.ID == r.PathValue("id") && j.State == "running" {
				j.cancel()
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		httpx.Error(w, http.StatusNotFound, "tâche introuvable")
	})
	// Croix de la liste : la tâche finie est oubliée, les vidéos restent sur le PC.
	add("DELETE /api/editor/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !m.forget(r.PathValue("id")) {
			httpx.Error(w, http.StatusConflict, "Cette tâche est encore en cours.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Supprimer une VOD téléchargée ou un export (pas les enregistrements d'OBS ni la musique).
	add("DELETE /api/editor/media", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		p, err := m.resolve(id)
		if err != nil || !(strings.HasPrefix(id, "vod/") || strings.HasPrefix(id, "out/")) {
			httpx.Error(w, http.StatusBadRequest, "fichier introuvable")
			return
		}
		if err := os.Remove(p); err != nil {
			log.Printf("editor : %v", err)
			httpx.Error(w, http.StatusConflict, "impossible de supprimer cette vidéo : elle est sûrement ouverte dans un lecteur ou dans Hune")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/editor/play", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ID string `json:"id"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		u, err := m.play(r.Context(), in.ID)
		if err != nil {
			httpx.Error(w, http.StatusNotFound, err.Error())
			return
		}
		httpx.JSON(w, map[string]any{"url": u, "hls": strings.HasPrefix(u, "/api/editor/hls/")})
	})
}

// PublicRoutes : la lecture des vidéos, protégée par le ticket (voir play).
func (m *Module) PublicRoutes(add func(string, http.HandlerFunc)) {
	m.publishCallbacks(add) // retours de connexion YouTube et TikTok, protégés par un state à usage unique
	add("GET /api/editor/stream/{ticket}", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		t, ok := m.tickets[r.PathValue("ticket")]
		m.mu.Unlock()
		if !ok || time.Now().After(t.expires) || t.path == "" {
			http.NotFound(w, r)
			return
		}
		f, err := os.Open(t.path)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		info, err := f.Stat()
		if err != nil {
			http.NotFound(w, r)
			return
		}
		ext := strings.ToLower(filepath.Ext(t.path))
		ctype := map[string]string{".mp4": "video/mp4", ".mov": "video/mp4", ".mkv": "video/webm", ".webm": "video/webm",
			".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".flac": "audio/flac", ".aac": "audio/aac"}[ext]
		w.Header().Set("Content-Type", ctype)
		w.Header().Set("Cache-Control", "private, no-store")
		http.ServeContent(w, r, "", info.ModTime(), f) // gère les requêtes partielles (avancer dans la vidéo)
	})
	// VOD en streaming : l'agent relaie la liste de lecture et les petits morceaux de Twitch
	// (la page ne peut pas les lire directement : Twitch n'autorise que son propre site).
	add("GET /api/editor/hls/{ticket}/{file}", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		t, ok := m.tickets[r.PathValue("ticket")]
		m.mu.Unlock()
		file := r.PathValue("file")
		if !ok || time.Now().After(t.expires) || t.base == "" || !hlsFile.MatchString(file) {
			http.NotFound(w, r)
			return
		}
		relay(w, r, t.base+file)
	})
}
