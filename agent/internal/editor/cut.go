package editor

import (
	"errors"
	"fmt"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// Segment : un morceau de la vidéo à garder, en secondes depuis le début.
type Segment struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
}

// Music : une musique de fond posée sous tout le montage (rejouée en boucle si trop courte).
type Music struct {
	Path   string
	Volume float64 // 0 à 1
}

// ExportPlan : tout ce qu'il faut pour fabriquer la vidéo finale.
type ExportPlan struct {
	Source      string
	Segments    []Segment
	VideoVolume float64 // volume du son de la vidéo, 0 à 1
	Music       *Music
	Texts       []Text // textes à l'écran (voir text.go)
	// Sous-titres (voir captions.go)
	Captions     []Caption
	CaptionStyle *CaptionStyle
	// Transition entre les morceaux (voir transition.go) et fondu au début et à la fin.
	Transition    string
	TransitionDur float64
	FadeEdges     bool
	// Format de l'image et voix (voir format.go)
	Format  string // "landscape" (par défaut), "vertical", "square", "portrait"
	Reframe string // "center", "blur", "facecam", "auto"
	Cam     *Rect  // cadre de la caméra, pour "facecam"
	Crop    *Rect  // cadre placé à la main, pour "manual"
	Voice   bool   // isoler la voix
	Silent  bool   // la vidéo n'a pas de piste son : on en met une vide
	Output  string

	reframe string // commandes du cadrage auto, calculées juste avant l'export
}

const maxSegments = 100

// Validate vérifie les morceaux : dans l'ordre où on les a posés, chacun d'au moins 0,2 s.
func (p ExportPlan) Validate() error {
	if len(p.Segments) == 0 {
		return errors.New("ajoute au moins un morceau à garder")
	}
	if len(p.Segments) > maxSegments {
		return fmt.Errorf("%d morceaux au plus", maxSegments)
	}
	for i, s := range p.Segments {
		if s.Start < 0 || s.End-s.Start < 0.2 {
			return fmt.Errorf("morceau %d : la fin doit venir après le début", i+1)
		}
	}
	if p.VideoVolume < 0 || p.VideoVolume > 2 || (p.Music != nil && (p.Music.Volume < 0 || p.Music.Volume > 2)) {
		return errors.New("volume hors limites")
	}
	if !ValidTransition(p.Transition) || p.TransitionDur < 0 || p.TransitionDur > 2 {
		return errors.New("transition inconnue")
	}
	if err := p.validateFormat(); err != nil {
		return err
	}
	if err := validateCaptions(p.Captions, p.CaptionStyle); err != nil {
		return err
	}
	return validateTexts(p.Texts)
}

// offsets : à quel moment du montage final commence chaque morceau.
func (p ExportPlan) offsets() []float64 {
	out := make([]float64, len(p.Segments))
	t, d := 0.0, p.transitionDur()
	for k, s := range p.Segments {
		out[k] = t
		t += s.End - s.Start - d
	}
	return out
}

// Fichiers posés dans le dossier de travail de ffmpeg quand il y a des textes.
const (
	assFile  = "hune.ass"
	fontsDir = "fonts"
)

// Duration : durée totale du montage, en secondes (les transitions font chevaucher les morceaux).
func (p ExportPlan) Duration() float64 {
	d := 0.0
	for _, s := range p.Segments {
		d += s.End - s.Start
	}
	if n := len(p.Segments); n > 1 {
		d -= float64(n-1) * p.transitionDur()
	}
	return d
}

func num(f float64) string { return strconv.FormatFloat(f, 'f', 3, 64) }

// Args construit la commande ffmpeg. Chaque morceau est ouvert comme une entrée à part
// avec -ss (saut direct au bon endroit, sans décoder le début d'une VOD de 4 h), puis
// les morceaux sont mis bout à bout (filtre concat). La vidéo est réencodée en H.264
// pour couper à l'image près, et le .mp4 démarre vite en ligne (+faststart).
// Avec des textes, ffmpeg doit être lancé dans le dossier qui contient hune.ass et fonts/.
func (p ExportPlan) Args() []string {
	args := []string{"-hide_banner", "-nostats", "-y", "-progress", "pipe:1"}
	for _, s := range p.Segments {
		args = append(args, "-ss", num(s.Start), "-t", num(s.End-s.Start), "-i", p.Source)
	}
	n := len(p.Segments)
	var f strings.Builder
	for i := range n {
		// settb : même base de temps partout, exigée par xfade
		fmt.Fprintf(&f, "[%d:v:0]setpts=PTS-STARTPTS,settb=AVTB[v%d];", i, i)
		if s := p.Segments[i]; p.Silent {
			fmt.Fprintf(&f, "anullsrc=r=48000:cl=stereo,atrim=duration=%s[a%d];", num(s.End-s.Start), i)
		} else {
			fmt.Fprintf(&f, "[%d:a:0]asetpts=PTS-STARTPTS[a%d];", i, i)
		}
	}
	p.joinFilter(&f)
	f.WriteString(";" + p.formatFilter("[cut]", "[framed]"))
	var video, sound []string // filtres posés ensuite sur l'image et sur le son
	sound = append(sound, p.voiceFilter()...)
	if p.ASS() != "" {
		video = append(video, fmt.Sprintf("subtitles=filename=%s:fontsdir=%s", assFile, fontsDir))
	}
	if e := p.edgeDur(); e > 0 {
		end := num(p.Duration() - e)
		video = append(video, "fade=t=in:st=0:d="+num(e), "fade=t=out:st="+end+":d="+num(e))
		sound = append(sound, "afade=t=in:st=0:d="+num(e), "afade=t=out:st="+end+":d="+num(e))
	}
	sound = append(sound, "volume="+num(p.VideoVolume))
	if len(video) == 0 {
		video = []string{"null"}
	}
	fmt.Fprintf(&f, ";[framed]%s[v];[cat]%s[voice]", strings.Join(video, ","), strings.Join(sound, ","))
	audio := "[voice]"
	if p.Music != nil {
		args = append(args, "-stream_loop", "-1", "-i", p.Music.Path)
		fmt.Fprintf(&f, ";[%d:a:0]volume=%s[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[mix]", n, num(p.Music.Volume))
		audio = "[mix]"
	}
	args = append(args, "-filter_complex", f.String(), "-map", "[v]", "-map", audio,
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
		"-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-f", "mp4", p.Output)
	return args
}

// ffmpegProgress lit une ligne de -progress (out_time_us=…) et renvoie les secondes écrites.
func ffmpegProgress(line string) (float64, bool) {
	v, ok := strings.CutPrefix(line, "out_time_us=")
	if !ok {
		v, ok = strings.CutPrefix(line, "out_time_ms=") // en microsecondes aussi, malgré son nom
	}
	if !ok {
		return 0, false
	}
	us, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
	if err != nil || us < 0 {
		return 0, false
	}
	return float64(us) / 1e6, true
}

var ytdlpPercent = regexp.MustCompile(`^\[download\]\s+([0-9.]+)%`)

// ytdlpProgress lit une ligne de yt-dlp (« [download]  42.0% of ~ 3.10GiB… »).
func ytdlpProgress(line string) (float64, bool) {
	m := ytdlpPercent.FindStringSubmatch(strings.TrimSpace(line))
	if m == nil {
		return 0, false
	}
	v, err := strconv.ParseFloat(m[1], 64)
	return v / 100, err == nil
}

var vodID = regexp.MustCompile(`^[0-9]{1,20}$`)

// Qualités proposées pour « Télécharger ». Twitch fournit chaque VOD en plusieurs
// définitions déjà prêtes : on prend la meilleure sous la hauteur choisie (pas de
// réencodage, juste moins de données à récupérer). "" ou "source" = l'original.
var qualityFormats = map[string]string{
	"source": "best",
	"1080":   "best[height<=1080]/best",
	"720":    "best[height<=720]/best",
	"480":    "best[height<=480]/best",
}

// ValidQuality dit si la qualité demandée fait partie de la liste.
func ValidQuality(q string) bool {
	_, ok := qualityFormats[q]
	return ok || q == ""
}

// ytdlpArgs : télécharger la VOD id en .mp4 dans dir/<id>.mp4, dans la qualité choisie.
// 8 morceaux sont récupérés en même temps (Twitch découpe la VOD en milliers de petits fichiers).
func ytdlpArgs(id, dir, ffmpeg, quality string) []string {
	format, ok := qualityFormats[quality]
	if !ok {
		format = qualityFormats["source"]
	}
	args := []string{"--newline", "--no-playlist", "--no-mtime", "--concurrent-fragments", "8",
		"-f", format, "--remux-video", "mp4", "-o", filepath.Join(dir, id+".%(ext)s")}
	if ffmpeg != "" {
		args = append(args, "--ffmpeg-location", ffmpeg)
	}
	return append(args, "https://www.twitch.tv/videos/"+id)
}
