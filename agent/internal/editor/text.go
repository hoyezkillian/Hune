package editor

// Textes posés sur la vidéo. Ils sont écrits dans un fichier de sous-titres « ASS »
// (le format des sous-titres stylés : police, contour, position, petites animations),
// que ffmpeg dessine sur l'image avec la bibliothèque libass (filtre subtitles).
// Les polices sont livrées avec Hune (web/public/fonts) : l'aperçu dans la page et la
// vidéo finale utilisent exactement les mêmes fichiers.

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
)

// Font : une police proposée. Family = le nom inscrit dans le fichier, que libass cherche.
type Font struct {
	File   string
	Family string
	Bold   bool
}

// Fonts : les polices proposées, par identifiant (même liste dans web/src/modules/editor/fonts.ts).
var Fonts = map[string]Font{
	"montserrat": {"Montserrat-ExtraBold.ttf", "Montserrat ExtraBold", false},
	"poppins":    {"Poppins-Bold.ttf", "Poppins", true},
	"bebas":      {"BebasNeue-Regular.ttf", "Bebas Neue", false},
	"anton":      {"Anton-Regular.ttf", "Anton", false},
	"bangers":    {"Bangers-Regular.ttf", "Bangers", false},
	"marker":     {"PermanentMarker-Regular.ttf", "Permanent Marker", false},
	"pacifico":   {"Pacifico-Regular.ttf", "Pacifico", false},
	"mono":       {"JetBrainsMono-ExtraBold.ttf", "JetBrains Mono ExtraBold", false},
}

// Tailles, en pixels sur une image de 1080 de haut, ou de 1080 de large en vertical
// (libass les met à l'échelle de la vidéo).
var textSizes = map[string]float64{"s": 44, "m": 64, "l": 92, "xl": 128}

// Text : un texte à l'écran. Start et End sont des temps de la vidéo d'origine : le texte
// suit son passage même si on change l'ordre des morceaux. Always = tout le long du montage.
type Text struct {
	Text   string  `json:"text"`
	Font   string  `json:"font"`
	Size   string  `json:"size"`  // "s", "m", "l", "xl"
	Color  string  `json:"color"` // "#rrggbb"
	Style  string  `json:"style"` // "outline" (contour), "box" (fond), "shadow" (ombre), "plain"
	Pos    int     `json:"pos"`   // 1 à 9 comme le pavé numérique : 7 8 9 en haut, 1 2 3 en bas
	Anim   string  `json:"anim"`  // "none", "fade" (fondu), "pop", "slide" (glisse vers le haut)
	Start  float64 `json:"start"`
	End    float64 `json:"end"`
	Always bool    `json:"always"`
	// Placement libre (glissé sur l'aperçu) : centre du texte en fractions de l'image finale.
	// Absent = la case Pos. Px : taille libre en pixels (même échelle que textSizes), 0 = Size.
	At *Point  `json:"at,omitempty"`
	Px float64 `json:"px,omitempty"`
}

// Point : une position dans l'image, en fractions (0 à 1) de sa largeur et de sa hauteur.
type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// fontSize : la taille du texte, libre si elle a été réglée à la main.
func (t Text) fontSize() float64 {
	if t.Px > 0 {
		return t.Px
	}
	return textSizes[t.Size]
}

// place : le point d'accroche et l'alignement ASS (5 = accroché par son centre en placement libre).
func (t Text) place(cw, ch float64) (align int, x, y float64) {
	if t.At != nil {
		return 5, t.At.X * cw, t.At.Y * ch
	}
	x, y = anchor(t.Pos, cw, ch)
	return t.Pos, x, y
}

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

const maxTexts = 50

func validateTexts(texts []Text) error {
	if len(texts) > maxTexts {
		return fmt.Errorf("%d textes au plus", maxTexts)
	}
	for i, t := range texts {
		n := i + 1
		switch {
		case strings.TrimSpace(t.Text) == "":
			return fmt.Errorf("texte %d : il est vide", n)
		case len([]rune(t.Text)) > 300:
			return fmt.Errorf("texte %d : 300 caractères au plus", n)
		case Fonts[t.Font].File == "":
			return fmt.Errorf("texte %d : police inconnue", n)
		case textSizes[t.Size] == 0 && t.Px == 0:
			return fmt.Errorf("texte %d : taille inconnue", n)
		case t.Px != 0 && (t.Px < 12 || t.Px > 400):
			return fmt.Errorf("texte %d : taille entre 12 et 400", n)
		case t.At != nil && (t.At.X < 0 || t.At.X > 1 || t.At.Y < 0 || t.At.Y > 1):
			return fmt.Errorf("texte %d : position hors de l'image", n)
		case !hexColor.MatchString(t.Color):
			return fmt.Errorf("texte %d : couleur invalide", n)
		case !strings.Contains("outline box shadow plain", t.Style) || t.Style == "":
			return fmt.Errorf("texte %d : style inconnu", n)
		case t.Pos < 1 || t.Pos > 9:
			return fmt.Errorf("texte %d : position inconnue", n)
		case !strings.Contains("none fade pop slide", t.Anim) || t.Anim == "":
			return fmt.Errorf("texte %d : animation inconnue", n)
		case !t.Always && (t.Start < 0 || t.End-t.Start < 0.2):
			return fmt.Errorf("texte %d : la fin doit venir après le début", n)
		}
	}
	return nil
}

// assColor : "#rrggbb" → "&H00BBGGRR" (l'ASS écrit les couleurs à l'envers, avec la transparence devant).
func assColor(hex string, alpha byte) string {
	h := strings.ToUpper(strings.TrimPrefix(hex, "#"))
	return fmt.Sprintf("&H%02X%s%s%s", alpha, h[4:6], h[2:4], h[0:2])
}

// assTime : 75.5 → "0:01:15.50"
func assTime(s float64) string {
	cs := int(math.Round(max(s, 0) * 100))
	return fmt.Sprintf("%d:%02d:%02d.%02d", cs/360000, cs/6000%60, cs/100%60, cs%100)
}

// assText : le texte tel quel à l'écran (les accolades et barres obliques ont un sens en ASS).
func assText(s string) string {
	s = strings.NewReplacer("\r\n", `\N`, "\n", `\N`, "\r", "", "{", "(", "}", ")", `\`, "/").Replace(strings.TrimSpace(s))
	return s
}

// anchor : le point où le texte est accroché, sur une image de cw × ch (marges de 5 % et 8 %).
func anchor(pos int, cw, ch float64) (x, y float64) {
	x = []float64{0.05, 0.5, 0.95}[(pos-1)%3] * cw
	y = []float64{0.9204, 0.5, 0.0796}[(pos-1)/3] * ch
	return
}

// Moment : un passage du montage final où un texte s'affiche.
type Moment struct{ From, To float64 }

// textMoments : où le texte apparaît dans le montage. offsets[k] = début du morceau k dans
// le montage. Un texte à cheval sur une coupe est affiché dans chaque morceau qu'il touche.
func textMoments(t Text, segs []Segment, offsets []float64, total float64) []Moment {
	if t.Always {
		return []Moment{{0, total}}
	}
	return moments(t.Start, t.End, segs, offsets)
}

// moments : où le passage [start, end] de la vidéo d'origine se retrouve dans le montage.
func moments(start, end float64, segs []Segment, offsets []float64) []Moment {
	var out []Moment
	for k, s := range segs {
		from, to := max(start, s.Start), min(end, s.End)
		if to-from < 0.05 {
			continue
		}
		out = append(out, Moment{offsets[k] + from - s.Start, offsets[k] + to - s.Start})
	}
	return out
}

// ASS fabrique le fichier de sous-titres des textes (vide s'il n'y a rien à afficher).
func (p ExportPlan) ASS() string {
	var ev strings.Builder
	cw, ch := p.canvas()
	offsets := p.offsets()
	total := p.Duration()
	for i, t := range p.Texts {
		_, x, y := t.place(cw, ch)
		for _, m := range textMoments(t, p.Segments, offsets, total) {
			var tags string
			switch t.Anim {
			case "fade":
				tags = fmt.Sprintf(`\pos(%.0f,%.0f)\fad(250,250)`, x, y)
			case "pop":
				tags = fmt.Sprintf(`\pos(%.0f,%.0f)\fad(80,150)\fscx40\fscy40\t(0,160,\fscx112\fscy112)\t(160,260,\fscx100\fscy100)`, x, y)
			case "slide":
				tags = fmt.Sprintf(`\move(%.0f,%.0f,%.0f,%.0f,0,300)\fad(200,200)`, x, y+70, x, y)
			default:
				tags = fmt.Sprintf(`\pos(%.0f,%.0f)`, x, y)
			}
			fmt.Fprintf(&ev, "Dialogue: 0,%s,%s,T%d,,0,0,0,,{%s}%s\n", assTime(m.From), assTime(m.To), i, tags, assText(t.Text))
		}
	}
	p.captionEvents(&ev, offsets)
	if ev.Len() == 0 {
		return ""
	}
	var b strings.Builder
	fmt.Fprintf(&b, "[Script Info]\nScriptType: v4.00+\nPlayResX: %.0f\nPlayResY: %.0f\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n", cw, ch)
	b.WriteString("[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n")
	for i, t := range p.Texts {
		align, _, _ := t.place(cw, ch)
		b.WriteString(styleLine(fmt.Sprintf("T%d", i), t.Font, t.fontSize(), t.Color, t.Style, align, 86))
	}
	if p.Captions != nil && p.CaptionStyle != nil {
		b.WriteString(p.CaptionStyle.assStyle())
	}
	b.WriteString("\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n")
	b.WriteString(ev.String())
	return b.String()
}

// styleLine : une ligne « Style: » de l'ASS (police, couleur, contour ou fond, alignement 1 à 9).
func styleLine(name, font string, size float64, color, style string, align int, marginV int) string {
	f := Fonts[font]
	bold := 0
	if f.Bold {
		bold = -1
	}
	border, outline, shadow := 1, 0.0, 0.0
	outlineColor, backColor := "&H00000000", "&H80000000"
	switch style {
	case "outline":
		outline = math.Round(size * 0.07)
	case "box":
		border, outline = 3, math.Round(size*0.2)
		outlineColor, backColor = "&H40000000", "&H40000000"
	case "shadow":
		shadow = math.Round(size * 0.06)
	}
	return fmt.Sprintf("Style: %s,%s,%.0f,%s,%s,%s,%s,%d,0,0,0,100,100,0,0,%d,%.0f,%.0f,%d,96,96,%d,1\n",
		name, f.Family, size, assColor(color, 0), assColor(color, 0), outlineColor, backColor, bold, border, outline, shadow, align, marginV)
}

// usedFonts : les fichiers de police à copier à côté du .ass pour l'export.
func (p ExportPlan) usedFonts() []string {
	seen := map[string]bool{}
	var out []string
	fonts := []string{}
	for _, t := range p.Texts {
		fonts = append(fonts, t.Font)
	}
	if len(p.Captions) > 0 && p.CaptionStyle != nil {
		fonts = append(fonts, p.CaptionStyle.Font)
	}
	for _, id := range fonts {
		if f := Fonts[id].File; f != "" && !seen[f] {
			seen[f] = true
			out = append(out, f)
		}
	}
	return out
}

var errNoFonts = errors.New("polices introuvables dans ce binaire : reconstruis-le avec scripts/build.sh")
