package panel

import (
	"math"
	"regexp"
	"slices"
)

// Settings : gardés dans panel.json.
type Settings struct {
	// Keep : en refermant le panneau, une version discrète reste affichée pendant qu'on joue.
	Keep bool `json:"keep"`
	// KeepChat : cette version montre aussi le chat Twitch.
	KeepChat bool `json:"keepChat"`
	// Hidden : invisible dans les captures d'écran, donc pour les spectateurs d'un live.
	Hidden bool `json:"hidden"`

	// Look : le fond, « dark », « light » ou « hune » (les couleurs de Hune, dans Theme).
	Look  string `json:"look"`
	Theme Theme  `json:"theme"`
	// Opacity : en %, pour toute la fenêtre.
	Opacity int `json:"opacity"`
	// Stats : les mesures montrées, parmi statNames.
	Stats []string `json:"stats"`
	// Cam : la caméra d'OBS. CamName : son nom dans OBS, « » la première, liveScene ce que voient
	// les spectateurs.
	Cam     bool   `json:"cam"`
	CamName string `json:"camName"`
	// Layout : la place du chat autour de la caméra, ou « split », chacun sa fenêtre.
	Layout string `json:"layout"`
	// Share : la part du chat quand il est à côté de la caméra.
	Share float64 `json:"share"`

	// X, Y : place sur l'écran, de 0 (gauche, haut) à 1 (droite, bas). La même pour le panneau
	// ouvert et la version discrète. Les tailles sont en pixels d'un écran à 100 % ; une hauteur
	// à 0 suit le contenu.
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	OpenW int     `json:"openW"`
	OpenH int     `json:"openH"`
	KeptW int     `json:"keptW"`
	KeptH int     `json:"keptH"`
	Chat  Box     `json:"chat"`
}

// Theme : les couleurs choisies dans Hune (web/src/core/prefs.ts). Le panneau a son propre
// navigateur, qui ne voit pas les réglages de la page : c'est elle qui les lui donne.
type Theme struct {
	Mode    string    `json:"mode"`
	Palette string    `json:"palette"`
	Glow    string    `json:"glow"`
	Tint    [2]string `json:"tint"`
}

// Box : place et taille d'une fenêtre.
type Box struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W int     `json:"w"`
	H int     `json:"h"`
}

const (
	width     = 380
	liveScene = "@live" // un nom de source ne peut pas être confondu : la page le traduit elle-même
	sideWidth = 560     // caméra et chat côte à côte : en dessous, on ne lit plus rien

	minOpenW, minKeptW, minH = 320, 180, 60
	maxSize                  = 4000
	minOpacity               = 30
)

var (
	statNames = []string{"fps", "cpu", "gpu", "ram"}
	layouts   = []string{"below", "above", "right", "left", "split"}
	hexColor  = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
	word      = regexp.MustCompile(`^[a-z]{1,20}$`)
)

func defaults() Settings {
	return Settings{
		Keep: true, KeepChat: true, Hidden: true, Look: "dark", Opacity: 90, Stats: slices.Clone(statNames),
		Theme: Theme{Mode: "dark", Palette: "hune", Glow: "normal", Tint: [2]string{"#4da3ff", "#a970ff"}},
		// Layout « below » : sans caméra, c'est le panneau d'avant.
		Layout: "below", Share: 0.5, X: 1, Y: 0, OpenW: width, KeptW: width,
		Chat: Box{X: 1, Y: 1, W: width, H: 300},
	}
}

// split : le chat est dans sa propre fenêtre.
func (s Settings) split() bool { return s.Layout == "split" && s.Cam && s.KeepChat }

// empty : rien à montrer pendant le jeu.
func (s Settings) empty() bool { return len(s.Stats) == 0 && !s.Cam && !s.KeepChat }

// clean ramène dans les bornes ce qui vient d'un fichier ou de la page.
func (s Settings) clean() Settings {
	d := defaults()
	one := func(v string, of []string, otherwise string) string {
		if slices.Contains(of, v) {
			return v
		}
		return otherwise
	}
	s.Look = one(s.Look, []string{"dark", "light", "hune"}, d.Look)
	s.Layout = one(s.Layout, layouts, d.Layout)
	s.Opacity = min(100, max(minOpacity, s.Opacity))
	stats := []string{}
	for _, n := range statNames { // toujours dans le même ordre, sans doublon
		if slices.Contains(s.Stats, n) {
			stats = append(stats, n)
		}
	}
	s.Stats = stats
	if len(s.CamName) > 200 {
		s.CamName = ""
	}
	if math.IsNaN(s.Share) || s.Share == 0 {
		s.Share = d.Share
	}
	s.Share = min(0.8, max(0.2, s.Share))
	t := s.Theme
	if t.Mode != "light" {
		t.Mode = "dark"
	}
	if !word.MatchString(t.Palette) || !word.MatchString(t.Glow) || !hexColor.MatchString(t.Tint[0]) || !hexColor.MatchString(t.Tint[1]) {
		mode := t.Mode
		t = d.Theme
		t.Mode = mode
	}
	s.Theme = t
	s.X, s.Y = fraction(s.X), fraction(s.Y)
	s.OpenW, s.OpenH = min(maxSize, max(minOpenW, s.OpenW)), height(s.OpenH)
	s.KeptW, s.KeptH = min(maxSize, max(minKeptW, s.KeptW)), height(s.KeptH)
	s.Chat = Box{X: fraction(s.Chat.X), Y: fraction(s.Chat.Y), W: min(maxSize, max(minKeptW, s.Chat.W)), H: height(s.Chat.H)}
	if s.Chat.H == 0 {
		s.Chat.H = d.Chat.H
	}
	return s
}

func height(h int) int {
	if h <= 0 {
		return 0
	}
	return min(maxSize, max(minH, h))
}

func fraction(v float64) float64 {
	if math.IsNaN(v) {
		return 0
	}
	return min(1, max(0, v))
}

// box donne la place et la taille d'une des trois formes : le chat seul, le panneau ouvert, ou la
// version discrète.
func (s Settings) box(side, open bool) Box {
	switch {
	case side:
		return s.Chat
	case open:
		return Box{X: s.X, Y: s.Y, W: s.OpenW, H: s.OpenH}
	}
	return Box{X: s.X, Y: s.Y, W: s.KeptW, H: s.KeptH}
}

func (s *Settings) put(side bool, at spot) {
	switch b := at.Box; {
	case side:
		s.Chat = b
	case at.Open:
		s.X, s.Y, s.OpenW, s.OpenH = b.X, b.Y, b.W, b.H
	default:
		s.X, s.Y, s.KeptW, s.KeptH = b.X, b.Y, b.W, b.H
	}
}

// keepBoxes garde les places et les tailles de s, et prend le reste dans from.
func (s Settings) keepBoxes(from Settings) Settings {
	from.X, from.Y, from.OpenW, from.OpenH, from.KeptW, from.KeptH, from.Chat = s.X, s.Y, s.OpenW, s.OpenH, s.KeptW, s.KeptH, s.Chat
	return from
}

// Change : un champ nil reste comme il est.
type Change struct {
	Keep     *bool     `json:"keep"`
	KeepChat *bool     `json:"keepChat"`
	Hidden   *bool     `json:"hidden"`
	Look     *string   `json:"look"`
	Theme    *Theme    `json:"theme"`
	Opacity  *int      `json:"opacity"`
	Stats    *[]string `json:"stats"`
	Cam      *bool     `json:"cam"`
	CamName  *string   `json:"camName"`
	Layout   *string   `json:"layout"`
	Share    *float64  `json:"share"`
	// Reset : places et tailles d'origine.
	Reset bool `json:"reset"`
}

func set[T any](to *T, from *T) {
	if from != nil {
		*to = *from
	}
}

// apply dit si les places ou les tailles ont changé.
func (s *Settings) apply(c Change) (boxes bool) {
	before := *s
	set(&s.Keep, c.Keep)
	set(&s.KeepChat, c.KeepChat)
	set(&s.Hidden, c.Hidden)
	set(&s.Look, c.Look)
	set(&s.Theme, c.Theme)
	set(&s.Opacity, c.Opacity)
	set(&s.Stats, c.Stats)
	set(&s.Cam, c.Cam)
	set(&s.CamName, c.CamName)
	set(&s.Layout, c.Layout)
	set(&s.Share, c.Share)
	if c.Reset {
		*s = defaults().keepBoxes(*s)
	}
	if (s.Layout == "left" || s.Layout == "right") && s.Cam && s.KeepChat && (c.Reset || c.Layout != nil || c.Cam != nil || c.KeepChat != nil) {
		s.OpenW, s.KeptW = max(s.OpenW, sideWidth), max(s.KeptW, sideWidth)
	}
	*s = s.clean()
	return before.keepBoxes(*s).differs(*s)
}

func (s Settings) differs(o Settings) bool {
	return s.box(false, true) != o.box(false, true) || s.box(false, false) != o.box(false, false) || s.Chat != o.Chat
}
