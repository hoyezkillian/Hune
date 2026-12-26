package editor

// Sous-titres automatiques. On extrait le son des morceaux gardés (ffmpeg, 16 kHz mono :
// ce qu'attend Whisper), Whisper écrit chaque mot avec son heure, puis on regroupe les
// mots en lignes courtes faciles à lire. Les heures sont rendues en temps de la vidéo
// d'origine, comme pour les textes : les sous-titres suivent leurs morceaux.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Word : un mot et le moment où il est dit (temps de la vidéo d'origine).
type Word struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
	Text  string  `json:"text"`
}

// Caption : une ligne de sous-titres. Words est vide si la ligne a été corrigée à la main
// (l'heure de chaque mot n'est alors plus connue : la ligne s'affiche d'un bloc).
type Caption struct {
	Start float64 `json:"start"`
	End   float64 `json:"end"`
	Text  string  `json:"text"`
	Words []Word  `json:"words"`
}

// CaptionStyle : l'allure de tous les sous-titres.
type CaptionStyle struct {
	Font      string `json:"font"`
	Size      string `json:"size"`
	Color     string `json:"color"`
	Highlight string `json:"highlight"` // couleur du mot en train d'être dit (mode "karaoke")
	Style     string `json:"style"`     // "outline", "box", "shadow", "plain"
	Pos       string `json:"pos"`       // "top", "middle", "bottom"
	Mode      string `json:"mode"`      // "line" (phrase), "karaoke" (mot surligné), "word" (un mot à la fois)
}

func (c CaptionStyle) validate() error {
	switch {
	case Fonts[c.Font].File == "" || textSizes[c.Size] == 0 || !hexColor.MatchString(c.Color) || !hexColor.MatchString(c.Highlight):
		return errors.New("sous-titres : style invalide")
	case !strings.Contains("outline box shadow plain", c.Style) || c.Style == "":
		return errors.New("sous-titres : style invalide")
	case c.Pos != "top" && c.Pos != "middle" && c.Pos != "bottom":
		return errors.New("sous-titres : position invalide")
	case c.Mode != "line" && c.Mode != "karaoke" && c.Mode != "word":
		return errors.New("sous-titres : mode invalide")
	}
	return nil
}

func validateCaptions(caps []Caption, st *CaptionStyle) error {
	if len(caps) == 0 {
		return nil
	}
	if st == nil {
		return errors.New("sous-titres : style manquant")
	}
	if len(caps) > 3000 {
		return errors.New("sous-titres : 3000 lignes au plus")
	}
	for i, c := range caps {
		if c.End-c.Start < 0.05 || c.Start < 0 || utf8.RuneCountInString(c.Text) > 200 || len(c.Words) > 60 {
			return fmt.Errorf("sous-titre %d invalide", i+1)
		}
	}
	return st.validate()
}

// Position des sous-titres : un peu plus haut que les textes en bas, pour laisser la place
// aux boutons de YouTube et TikTok (encore plus haut en vertical).
func (c CaptionStyle) anchor(cw, ch float64) (align int, x, y float64) {
	switch c.Pos {
	case "top":
		return 8, cw / 2, ch * 0.111
	case "middle":
		return 5, cw / 2, ch * 0.574 // juste sous le centre, là où on regarde
	}
	if ch > cw {
		return 2, cw / 2, ch * 0.78
	}
	return 2, cw / 2, ch * 0.87
}

func (c CaptionStyle) assStyle() string {
	align, _, _ := c.anchor(1920, 1080)
	return styleLine("CAP", c.Font, textSizes[c.Size], c.Color, c.Style, align, 140)
}

// captionEvents ajoute les lignes de sous-titres au fichier ASS.
func (p ExportPlan) captionEvents(ev *strings.Builder, offsets []float64) {
	st := p.CaptionStyle
	if st == nil {
		return
	}
	_, x, y := st.anchor(p.canvas())
	pos := fmt.Sprintf(`\pos(%.0f,%.0f)`, x, y)
	hl := assColor(st.Highlight, 0)
	emit := func(from, to float64, tags, text string) {
		for _, m := range moments(from, to, p.Segments, offsets) {
			fmt.Fprintf(ev, "Dialogue: 1,%s,%s,CAP,,0,0,0,,{%s%s}%s\n", assTime(m.From), assTime(m.To), pos, tags, text)
		}
	}
	for _, c := range p.Captions {
		if st.Mode == "line" || len(c.Words) == 0 {
			emit(c.Start, c.End, "", assText(c.Text))
			continue
		}
		for i, w := range c.Words {
			end := c.End
			if i+1 < len(c.Words) {
				end = c.Words[i+1].Start // le mot reste allumé jusqu'au suivant : pas de trou
			}
			if st.Mode == "word" {
				emit(w.Start, end, `\fscx70\fscy70\t(0,90,\fscx100\fscy100)`, assText(w.Text))
				continue
			}
			var line strings.Builder
			for k, o := range c.Words {
				if k > 0 {
					line.WriteString(" ")
				}
				if k == i {
					fmt.Fprintf(&line, `{\1c%s\fscx108\fscy108}%s{\r}`, hl, assText(o.Text))
				} else {
					line.WriteString(assText(o.Text))
				}
			}
			emit(w.Start, end, "", line.String())
		}
	}
}

// ── Transcription ─────────────────────────────────────────────

// whisperJSON : ce que whisper-cli écrit avec -oj (un mot par entrée grâce à -ml 1 -sow).
type whisperJSON struct {
	Transcription []struct {
		Offsets struct {
			From int64 `json:"from"` // millisecondes
			To   int64 `json:"to"`
		} `json:"offsets"`
		Text string `json:"text"`
	} `json:"transcription"`
}

// parseWhisper lit la sortie de Whisper et rend les mots, en temps du fichier son.
func parseWhisper(b []byte) ([]Word, error) {
	var w whisperJSON
	if err := json.Unmarshal(b, &w); err != nil {
		return nil, err
	}
	var out []Word
	for _, t := range w.Transcription {
		text := strings.TrimSpace(t.Text)
		if text == "" || (strings.HasPrefix(text, "[") && strings.HasSuffix(text, "]")) { // [Musique], [BLANK_AUDIO]…
			continue
		}
		from, to := float64(t.Offsets.From)/1000, float64(t.Offsets.To)/1000
		// Un signe seul (« , » « ! ») se colle au mot d'avant.
		if len(out) > 0 && strings.Trim(text, ".,;:!?…»\"'") == "" {
			out[len(out)-1].Text += text
			out[len(out)-1].End = max(out[len(out)-1].End, to)
			continue
		}
		out = append(out, Word{Start: from, End: max(to, from+0.05), Text: text})
	}
	return out, nil
}

// toSource replace les mots dans la vidéo d'origine. Le fichier son met les morceaux bout à
// bout : le mot à l'instant t du son appartient au morceau dont la plage contient t.
// Il renvoie aussi, pour chaque mot, le numéro de son morceau.
func toSource(words []Word, segs []Segment) ([]Word, []int) {
	out := make([]Word, 0, len(words))
	idx := make([]int, 0, len(words))
	for _, w := range words {
		cum := 0.0
		for k, s := range segs {
			d := s.End - s.Start
			if w.Start < cum+d || k == len(segs)-1 {
				start := s.Start + max(w.Start-cum, 0)
				end := min(s.Start+max(w.End-cum, 0), s.End)
				out = append(out, Word{Start: start, End: max(end, min(start+0.05, s.End)), Text: w.Text})
				idx = append(idx, k)
				break
			}
			cum += d
		}
	}
	return out, idx
}

const (
	lineChars = 34  // au-delà, on passe à la ligne suivante
	lineSecs  = 3.5 // une ligne ne reste pas plus longtemps
	pauseSecs = 0.7 // un silence plus long coupe la ligne
)

var sentenceEnd = regexp.MustCompile(`[.!?…]["»]?$`)

// groupLines regroupe les mots en lignes courtes : coupe sur une fin de phrase, un silence,
// une ligne trop longue ou un changement de morceau.
func groupLines(words []Word, seg []int) []Caption {
	var out []Caption
	var cur []Word
	flush := func() {
		if len(cur) == 0 {
			return
		}
		texts := make([]string, len(cur))
		for i, w := range cur {
			texts[i] = w.Text
		}
		out = append(out, Caption{Start: cur[0].Start, End: cur[len(cur)-1].End, Text: strings.Join(texts, " "), Words: cur})
		cur = nil
	}
	chars := 0
	for i, w := range words {
		if len(cur) > 0 {
			last := cur[len(cur)-1]
			if seg[i] != seg[i-1] || w.Start-last.End > pauseSecs || chars+1+utf8.RuneCountInString(w.Text) > lineChars || w.End-cur[0].Start > lineSecs {
				flush()
				chars = 0
			}
		}
		if len(cur) > 0 {
			chars++
		}
		cur = append(cur, w)
		chars += utf8.RuneCountInString(w.Text)
		if sentenceEnd.MatchString(w.Text) {
			flush()
			chars = 0
		}
	}
	flush()
	return out
}

// CaptionInput : ce que la page envoie pour lancer la transcription.
type CaptionInput struct {
	Source   string    `json:"source"`
	Segments []Segment `json:"segments"`
	Language string    `json:"language"` // "fr", "en", "auto"
	Model    string    `json:"model"`    // "fast", "precise", "best"
	// Translate : Whisper écrit directement en anglais ce qui est dit dans une autre langue.
	Translate bool `json:"translate"`
}

var langCode = regexp.MustCompile(`^(auto|[a-z]{2})$`)

// captionArgs : la commande ffmpeg qui extrait le son des morceaux, bout à bout, en .wav 16 kHz mono.
func captionArgs(src string, segs []Segment, out string) []string {
	args := []string{"-hide_banner", "-nostats", "-y", "-progress", "pipe:1"}
	for _, s := range segs {
		args = append(args, "-ss", num(s.Start), "-t", num(s.End-s.Start), "-i", src)
	}
	var f strings.Builder
	for i := range segs {
		fmt.Fprintf(&f, "[%d:a:0]", i)
	}
	fmt.Fprintf(&f, "concat=n=%d:v=0:a=1[a]", len(segs))
	return append(args, "-filter_complex", f.String(), "-map", "[a]", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", out)
}

var whisperStamp = regexp.MustCompile(`^\[(\d+):(\d+):(\d+)\.(\d+) --> `)

func (m *Module) captions(in CaptionInput) (*Job, error) {
	vod, remote := strings.CutPrefix(in.Source, "twitch/")
	var src string
	if remote {
		if !vodID.MatchString(vod) {
			return nil, errors.New("VOD inconnue")
		}
	} else {
		var err error
		if src, err = m.resolve(in.Source); err != nil || strings.HasPrefix(in.Source, "music/") {
			return nil, errors.New("vidéo introuvable")
		}
	}
	if _, ok := whisperModels[in.Model]; !ok {
		return nil, errors.New("modèle inconnu")
	}
	if !langCode.MatchString(in.Language) {
		return nil, errors.New("langue inconnue")
	}
	plan := ExportPlan{Segments: in.Segments, VideoVolume: 1}
	if err := plan.Validate(); err != nil {
		return nil, err
	}
	total := plan.Duration()
	return m.startJob("captions", "Sous-titres", in.Source, func(ctx context.Context, j *Job) error {
		ffmpeg, err := m.tool(ctx, j, "ffmpeg")
		if err != nil {
			return err
		}
		cli := whisperCLI(m.toolsDir)
		if cli == "" {
			m.install.Lock()
			m.update(j, "installation de Whisper (une seule fois)…", -1)
			cli, err = installWhisper(ctx, m.toolsDir)
			m.install.Unlock()
			if err != nil {
				return fmt.Errorf("Whisper : %w", err)
			}
		}
		model, err := m.whisperModel(ctx, j, in.Model)
		if err != nil {
			return err
		}
		if remote {
			m.update(j, "adresse de la VOD sur Twitch…", 0.3)
			if src, err = m.streamURL(ctx, j, vod, true); err != nil {
				return err
			}
		}
		if !remote && !hasSound(ctx, ffmpeg, src) {
			return errors.New("cette vidéo n'a pas de son : il n'y a rien à écrire")
		}
		// Whisper tourne dans le dossier des outils, avec des chemins relatifs : sous Windows, il ne
		// sait pas ouvrir un chemin qui contient un accent (C:\Users\Rémi\…).
		work, err := os.MkdirTemp(m.toolsDir, "captions-")
		if err != nil {
			return err
		}
		inTools := func(p string) string {
			if rel, err := filepath.Rel(m.toolsDir, p); err == nil {
				return rel
			}
			return p
		}
		defer os.RemoveAll(work)
		wav := filepath.Join(work, "voice.wav")
		m.update(j, "extraction du son…", 0.3)
		err = runTool(ctx, ffmpeg, captionArgs(src, in.Segments, wav), func(l string) {
			if s, ok := ffmpegProgress(l); ok && total > 0 {
				m.update(j, "", 0.3+0.1*s/total)
			}
		})
		if err != nil {
			return err
		}
		m.update(j, "l'IA écoute ta voix…", 0.4)
		args := []string{"-m", inTools(model), "-f", inTools(wav), "-l", in.Language, "-oj", "-of", inTools(filepath.Join(work, "words")),
			"-ml", "1", "-sow", "-t", strconv.Itoa(max(1, runtime.NumCPU()-1))}
		if in.Translate {
			args = append(args, "-tr")
		}
		err = runToolIn(ctx, m.toolsDir, cli, args, func(l string) {
			if s := whisperStamp.FindStringSubmatch(strings.TrimSpace(l)); s != nil && total > 0 {
				h, _ := strconv.Atoi(s[1])
				mi, _ := strconv.Atoi(s[2])
				sec, _ := strconv.Atoi(s[3])
				m.update(j, "", 0.4+0.58*float64(h*3600+mi*60+sec)/total)
			}
		})
		if err != nil {
			return fmt.Errorf("Whisper : %w", err)
		}
		b, err := os.ReadFile(filepath.Join(work, "words.json"))
		if err != nil {
			return errors.New("Whisper n'a rien écrit")
		}
		words, err := parseWhisper(b)
		if err != nil {
			return err
		}
		src, seg := toSource(words, in.Segments)
		caps := groupLines(src, seg)
		m.mu.Lock()
		m.results[j.ID] = caps
		m.mu.Unlock()
		if len(caps) == 0 {
			return errors.New("aucune parole entendue dans les morceaux gardés")
		}
		return nil
	}), nil
}
