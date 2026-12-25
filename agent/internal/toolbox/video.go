package toolbox

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Limites d'envoi de Discord par fichier, en Mo (support.discord.com, relu le 25 déc. 2026) :
// 20 gratuit (10 avant août 2026), 50 Nitro Basic, 500 Nitro (Discord annonce jusqu'à 1 Go).
var discordLimits = []int{10, 20, 50, 500}

// media : ce que ffmpeg dit d'un fichier.
type media struct {
	seconds       float64
	video, audio  string // codecs, "" si absent
	pixels        string // "yuv420p"…
	width, height int
	hdr           bool // vidéo HDR (iPhone…) : à ramener en couleurs normales
}

var (
	reDuration = regexp.MustCompile(`Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)`)
	reVideo    = regexp.MustCompile(`(?m)^\s*Stream #.*: Video: (\w+)(.*)$`)
	reAudio    = regexp.MustCompile(`(?m)^\s*Stream #.*: Audio: (\w+)`)
	rePixels   = regexp.MustCompile(`\b(yuvj?4\w+|p010le|nv12|gbrp\w*|bgr\w+|rgb\w+|pal8)\b`)
	reSize     = regexp.MustCompile(`\b(\d{2,5})x(\d{2,5})\b`)
)

func parseMedia(out string) media {
	var md media
	if d := reDuration.FindStringSubmatch(out); d != nil {
		h, _ := strconv.ParseFloat(d[1], 64)
		mn, _ := strconv.ParseFloat(d[2], 64)
		s, _ := strconv.ParseFloat(d[3], 64)
		md.seconds = h*3600 + mn*60 + s
	}
	for _, v := range reVideo.FindAllStringSubmatch(out, -1) {
		if strings.Contains(v[2], "attached pic") {
			continue // pochette d'un morceau de musique
		}
		md.video = v[1]
		md.pixels = rePixels.FindString(v[2])
		if s := reSize.FindStringSubmatch(v[2]); s != nil {
			md.width, _ = strconv.Atoi(s[1])
			md.height, _ = strconv.Atoi(s[2])
		}
		md.hdr = strings.Contains(v[2], "arib-std-b67") || strings.Contains(v[2], "smpte2084")
		break
	}
	if a := reAudio.FindStringSubmatch(out); a != nil {
		md.audio = a[1]
	}
	return md
}

// base : options communes. protocol_whitelist empêche un fichier piégé d'aller lire une adresse en ligne.
var base = []string{"-hide_banner", "-nostats", "-y", "-progress", "pipe:1", "-protocol_whitelist", "file"}

// probe lit la fiche d'un fichier : « ffmpeg -i » sans sortie l'affiche, puis s'arrête en erreur.
func probe(ctx context.Context, ffmpeg, path string) (media, error) {
	cmd := exec.CommandContext(ctx, ffmpeg, "-hide_banner", "-protocol_whitelist", "file", "-i", path)
	quiet(cmd)
	out, _ := cmd.CombinedOutput()
	md := parseMedia(string(out))
	if md.video == "" && md.audio == "" {
		return md, errors.New("ce fichier est illisible ou abîmé")
	}
	if md.seconds == 0 {
		// Certains fichiers (enregistrements faits par un navigateur) n'ont pas de durée écrite : on les parcourt.
		_ = run(ctx, "", ffmpeg, append(slices.Clone(base), "-i", path, "-map", "0", "-c", "copy", "-f", "null", "-"), func(l string) {
			if s, ok := progressSeconds(l); ok {
				md.seconds = s
			}
		})
	}
	return md, ctx.Err()
}

func progressSeconds(line string) (float64, bool) {
	v, ok := strings.CutPrefix(line, "out_time_us=")
	if !ok {
		return 0, false
	}
	us, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
	return float64(us) / 1e6, err == nil && us >= 0
}

// ── Compresser pour Discord ──────────────────────────────────

// target : les réglages qui font tenir une vidéo sous la limite.
type target struct {
	video, audio int // débits en kbit/s
	side         int // petit côté de l'image (1080, 720…), jamais agrandi
	fps          int // images par seconde au plus
}

// fit répartit la place disponible entre l'image et le son. ratio < 1 laisse une marge.
// L'image est réduite quand le débit ne suffit plus : une vidéo 480p nette se regarde mieux
// qu'une 1080p pleine de carrés.
func fit(seconds float64, limitMB int, sound bool, ratio float64) (target, error) {
	if seconds <= 0 {
		return target{}, errors.New("durée de la vidéo introuvable")
	}
	total := int(float64(limitMB) * 8000 * ratio / seconds)
	var t target
	if sound {
		t.audio = 48
		for _, step := range [][2]int{{250, 64}, {500, 96}, {1000, 128}} {
			if total >= step[0] {
				t.audio = step[1]
			}
		}
	}
	t.video = min(total-t.audio, 12000)
	if t.video < 100 {
		return target{}, fmt.Errorf("cette vidéo est trop longue pour tenir dans %d Mo. Garde un passage avec HUNE Editor, puis réessaie", limitMB)
	}
	t.side = 240
	for _, step := range [][2]int{{220, 360}, {400, 480}, {1000, 720}, {2300, 1080}, {9000, 1440}} {
		if t.video >= step[0] {
			t.side = step[1]
		}
	}
	t.fps = 30
	if t.video >= 4000 {
		t.fps = 60
	}
	return t, nil
}

// scale réduit l'image pour que son petit côté fasse side pixels au plus (marche aussi en vertical).
func scale(side int) string {
	return fmt.Sprintf(`scale=w='if(gte(iw,ih),-2,2*trunc(min(iw,%[1]d)/2))':h='if(gte(iw,ih),2*trunc(min(ih,%[1]d)/2),-2)'`, side)
}

const toSDR = "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"

func filters(md media, more ...string) string {
	if md.hdr {
		more = append(more, toSDR)
	}
	return strings.Join(append(more, "format=yuv420p"), ",")
}

// passArgs : encodage en deux passes. La première repère les scènes difficiles, la seconde
// leur donne plus de place : c'est ce qui permet de viser une taille précise.
func passArgs(src, out string, md media, t target, pass int) []string {
	a := append(slices.Clone(base), "-i", src, "-map", "0:V:0", "-vf", filters(md, scale(t.side)), "-fpsmax", strconv.Itoa(t.fps),
		"-c:v", "libx264", "-preset", "fast", "-b:v", fmt.Sprintf("%dk", t.video), "-pass", strconv.Itoa(pass), "-passlogfile", "hune")
	if pass == 1 {
		return append(a, "-an", "-f", "null", "-")
	}
	if t.audio > 0 {
		a = append(a, "-map", "0:a:0", "-c:a", "aac", "-ac", "2", "-b:a", fmt.Sprintf("%dk", t.audio))
	}
	return append(a, "-map_metadata", "-1", "-movflags", "+faststart", out)
}

func (m *Module) forDiscord(ctx context.Context, j *Job, dir, ffmpeg string, in upload, md media, limitMB int) (result, error) {
	limit := int64(limitMB) * 1_000_000 // on compte au plus juste : 1 Mo = 1 000 000 octets
	if md.video == "" {
		return m.soundForDiscord(ctx, j, dir, ffmpeg, in, md, limitMB)
	}
	out := filepath.Join(dir, "out.mp4")
	for ratio := 0.95; ratio > 0.6; ratio -= 0.1 {
		t, err := fit(md.seconds, limitMB, md.audio != "", ratio)
		if err != nil {
			return result{}, err
		}
		for pass := 1; pass <= 2; pass++ {
			from, step := 0.0, "lecture de la vidéo…"
			if pass == 2 {
				from, step = 0.4, "compression…"
			}
			m.update(j, step, from)
			err := run(ctx, dir, ffmpeg, passArgs(in.path, out, md, t, pass), m.track(j, md.seconds, from, []float64{0.4, 0.6}[pass-1]))
			if err != nil {
				return result{}, err
			}
		}
		if st, err := os.Stat(out); err != nil {
			return result{}, err
		} else if st.Size() < limit {
			note := ""
			if small := min(md.width, md.height); small > t.side {
				note = fmt.Sprintf("Image réduite en %dp pour rester nette.", t.side)
			}
			return result{path: out, name: stem(in.name) + " (Discord).mp4", note: note}, nil
		}
		m.update(j, "encore un peu trop lourd, deuxième essai…", 0)
	}
	return result{}, fmt.Errorf("impossible de descendre sous %d Mo sans tout abîmer", limitMB)
}

func (m *Module) soundForDiscord(ctx context.Context, j *Job, dir, ffmpeg string, in upload, md media, limitMB int) (result, error) {
	if md.seconds <= 0 {
		return result{}, errors.New("durée du son introuvable")
	}
	rate := min(int(float64(limitMB)*8000*0.95/md.seconds), 192)
	if rate < 32 {
		return result{}, fmt.Errorf("ce son est trop long pour tenir dans %d Mo", limitMB)
	}
	out := filepath.Join(dir, "out.mp3")
	m.update(j, "compression…", 0)
	err := run(ctx, dir, ffmpeg, append(slices.Clone(base), "-i", in.path, "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", fmt.Sprintf("%dk", rate), out), m.track(j, md.seconds, 0, 1))
	return result{path: out, name: stem(in.name) + " (Discord).mp3"}, err
}

// track fait avancer la barre : ffmpeg écrit régulièrement à quelle seconde de la vidéo il en est.
func (m *Module) track(j *Job, seconds, from, share float64) func(string) {
	return func(l string) {
		if s, ok := progressSeconds(l); ok && seconds > 0 {
			m.update(j, "", from+share*min(s/seconds, 1))
		}
	}
}

// ── Convertir ────────────────────────────────────────────────

const gifSeconds = 30 // un GIF plus long pèserait des centaines de Mo

func convertArgs(to, src, out string, md media) ([]string, error) {
	a := append(slices.Clone(base), "-i", src)
	switch to {
	case "mp4":
		if md.video == "" {
			return nil, errors.New("ce fichier ne contient que du son : choisis MP3")
		}
		a = append(a, "-map", "0:V:0", "-map", "0:a:0?")
		if md.video == "h264" && (md.pixels == "yuv420p" || md.pixels == "yuvj420p") {
			a = append(a, "-c:v", "copy") // déjà le bon format à l'intérieur : quelques secondes, sans perte
		} else {
			a = append(a, "-vf", filters(md, scale(4320)), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20")
		}
		if md.audio == "aac" || md.audio == "mp3" {
			a = append(a, "-c:a", "copy")
		} else {
			a = append(a, "-c:a", "aac", "-b:a", "192k")
		}
		return append(a, "-movflags", "+faststart", out), nil
	case "mp3":
		if md.audio == "" {
			return nil, errors.New("cette vidéo n’a pas de son")
		}
		return append(a, "-map", "0:a:0", "-c:a", "libmp3lame", "-q:a", "2", out), nil
	case "gif":
		if md.video == "" {
			return nil, errors.New("ce fichier ne contient que du son")
		}
		// Un GIF n'a que 256 couleurs : palettegen choisit les meilleures pour cette vidéo.
		f := "[0:V:0]" + filters(md, "fps=12", scale(320)) + ",split[a][b];[a]palettegen[p];[b][p]paletteuse"
		return append(a, "-t", strconv.Itoa(gifSeconds), "-filter_complex", f, "-loop", "0", out), nil
	}
	return nil, errors.New("format inconnu")
}

func (m *Module) convert(file, to string, limit int) (Job, error) {
	allowed := [][]string{videoExt, audioExt}
	switch to {
	case "discord":
		if !slices.Contains(discordLimits, limit) {
			return Job{}, errors.New("limite inconnue")
		}
	case "mp4", "gif":
		allowed = allowed[:1]
	case "mp3":
	case "jpg", "png":
		allowed = [][]string{heicExt}
	default:
		return Job{}, errors.New("format inconnu")
	}
	ins, err := m.take([]string{file}, allowed...)
	if err != nil {
		return Job{}, err
	}
	in := ins[0]
	kind := to
	if is(in.name, heicExt) {
		kind = "image"
	}
	return m.start(kind, in.name, ins, true, func(ctx context.Context, j *Job, dir string) (result, error) {
		ffmpeg, err := m.tool(ctx, j, "ffmpeg")
		if err != nil {
			return result{}, err
		}
		if kind == "image" {
			m.update(j, "conversion…", 0)
			out := filepath.Join(dir, "out."+to)
			return result{path: out, name: stem(in.name) + "." + to}, heic(ctx, ffmpeg, in.path, out)
		}
		md, err := probe(ctx, ffmpeg, in.path)
		if err != nil {
			return result{}, err
		}
		if to == "discord" {
			return m.forDiscord(ctx, j, dir, ffmpeg, in, md, limit)
		}
		out := filepath.Join(dir, "out."+to)
		args, err := convertArgs(to, in.path, out, md)
		if err != nil {
			return result{}, err
		}
		length, note := md.seconds, ""
		if to == "gif" && length > gifSeconds {
			length, note = gifSeconds, fmt.Sprintf("Les %d premières secondes seulement.", gifSeconds)
		}
		m.update(j, "conversion…", 0)
		return result{path: out, name: stem(in.name) + "." + to, note: note}, run(ctx, dir, ffmpeg, args, m.track(j, length, 0, 1))
	}), nil
}

func (m *Module) tool(ctx context.Context, j *Job, name string) (string, error) {
	return m.deps.Tool(ctx, name, func(step string) { m.update(j, step, -1) })
}
