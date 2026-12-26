package challenge

import (
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"unicode/utf8"
)

const (
	maxBlocks   = 30
	maxCounters = 12
	maxPictures = 8 // images posées dans le panneau, en plus du fond
)

// Block : un morceau du panneau. Son dessin est dans draw.js.
type Block struct {
	ID      string  `json:"id"`
	Kind    string  `json:"kind"`
	Text    string  `json:"text"`    // le texte, ou le nom sous un nombre ; « - » : aucun nom
	Counter string  `json:"counter"` // compteur montré (counter, bar, versus, ratio)
	Versus  string  `json:"versus"`  // l'autre compteur (versus, ratio)
	Size    int     `json:"size"`    // en %, quand Hune range les blocs
	Color   string  `json:"color"`   // vide : lisible sur le fond ; « accent » ; #rrggbb
	Align   string  `json:"align"`   // vide = au centre, left, right
	Plate   bool    `json:"plate"`   // un fond derrière ce bloc
	Hidden  bool    `json:"hidden"`
	Image   string  `json:"image"` // bloc image : data:image/…
	Ratio   float64 `json:"ratio"` // largeur / hauteur de cette image
	At      *Place  `json:"at"`    // sa place, quand on place à la main
}

// Place : en fractions du panneau.
type Place struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

var blockKinds = []string{"title", "text", "game", "cover", "boss", "total", "done", "last", "games", "bar", "attempt", "counter", "versus", "ratio", "clock", "hour", "image"}

func (c *Challenge) cleanCounters() error {
	if c.Counters == nil {
		c.Counters = []Counter{}
	}
	if len(c.Counters) > maxCounters {
		return errors.New("12 compteurs au plus")
	}
	seen := map[string]bool{}
	for i := range c.Counters {
		x := &c.Counters[i]
		x.Name = tidyText(x.Name)
		if x.Name == "" || utf8.RuneCountInString(x.Name) > 24 {
			return errors.New("donne un nom à chaque compteur (24 caractères au plus)")
		}
		if !idRe.MatchString(x.ID) || seen[x.ID] || slices.Contains(builtIn, x.ID) {
			return errors.New("réglage du défi invalide")
		}
		seen[x.ID] = true
		x.Value, x.Goal = bound(x.Value), bound(x.Goal)
	}
	return nil
}

func (c *Challenge) cleanBlocks() error {
	if c.Blocks == nil {
		c.Blocks = []Block{}
	}
	if len(c.Blocks) > maxBlocks {
		return errors.New("30 blocs au plus")
	}
	seen, pictures := map[string]bool{}, 0
	for i := range c.Blocks {
		b := &c.Blocks[i]
		if b.Text = tidyText(b.Text); utf8.RuneCountInString(b.Text) > 120 {
			return errors.New("ce texte est trop long")
		}
		bad := !idRe.MatchString(b.ID) || seen[b.ID] || !slices.Contains(blockKinds, b.Kind) ||
			b.Size < 40 || b.Size > 300 || b.Color != "" && b.Color != "accent" && !colorRe.MatchString(b.Color) ||
			!slices.Contains([]string{"", "left", "right"}, b.Align) || len(b.Counter) > 40 || len(b.Versus) > 40
		if p := b.At; p != nil {
			bad = bad || !(p.W >= 0.02 && p.H >= 0.02 && p.W <= 1 && p.H <= 1 && p.X >= -0.001 && p.Y >= -0.001 && p.X+p.W <= 1.001 && p.Y+p.H <= 1.001)
		}
		if bad {
			return errors.New("réglage du défi invalide")
		}
		seen[b.ID] = true
		if b.Kind != "image" {
			b.Image, b.Ratio = "", 0
			continue
		}
		if pictures++; pictures > maxPictures {
			return errors.New("8 images au plus dans le panneau")
		}
		if len(b.Image) > maxImage*2 || !isPicture(b.Image) || !(b.Ratio > 0.05 && b.Ratio < 20) {
			return errors.New("image illisible")
		}
	}
	return nil
}

// Shows dit si ce genre de bloc est affiché.
func (c Challenge) Shows(kind string) bool {
	return slices.ContainsFunc(c.Blocks, func(b Block) bool { return b.Kind == kind && !b.Hidden })
}

// read relit challenge.json, aussi dans sa première forme (essais du 26 déc. 2026), sans blocs.
func read(b []byte) (Challenge, error) {
	c := fresh()
	if err := json.Unmarshal(b, &c); err != nil {
		return c, err
	}
	var old struct {
		Blocks                *[]Block
		Title, Subtitle, Rule string
		Deaths                int
		Hide                  []string
		Look                  struct{ Serif bool }
	}
	if json.Unmarshal(b, &old) == nil && old.Blocks == nil {
		c.Blocks = nil
		add := func(kind, text string, size int, color string) {
			c.Blocks = append(c.Blocks, Block{ID: kind + strconv.Itoa(len(c.Blocks)), Kind: kind, Text: text, Size: size, Color: color})
		}
		add("title", old.Title, 100, "")
		if old.Subtitle != "" {
			add("text", old.Subtitle, 80, "")
		}
		if old.Rule != "" {
			add("text", old.Rule, 100, "accent")
		}
		if len(c.Games) > 0 {
			add("game", "", 100, "")
		}
		if !slices.Contains(old.Hide, "attempt") {
			add("attempt", "", 100, "")
		}
		if len(c.Games) > 0 && !slices.Contains(old.Hide, "last") {
			add("last", "", 100, "")
		}
		if len(c.Games) > 0 {
			add("total", "", 100, "")
		}
		c.Counters = []Counter{{ID: "death", Name: "Morts", Value: old.Deaths}}
		if !slices.Contains(old.Hide, "deaths") {
			add("counter", "", 100, "")
			c.Blocks[len(c.Blocks)-1].Counter = "death"
		}
		if !slices.Contains(old.Hide, "clock") {
			add("clock", "", 100, "")
		}
		if len(c.Games) > 1 && !slices.Contains(old.Hide, "games") {
			add("games", "", 100, "")
		}
		if !old.Look.Serif {
			c.Look.Font = "sans"
		}
	}
	return c, c.clean()
}
