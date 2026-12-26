package live

// L'habillage d'une image dans une scène : contour, coins arrondis, bords en fondu, transparence.
// OBS n'a pas ces réglages, mais il sait poser une image sur une source (son filtre « masque ») :
// Hune dessine donc trois petites images et les donne à OBS.
//   - creux  : l'image d'origine est noircie là où passe le contour ;
//   - trait  : la couleur du contour est ajoutée dans ce creux ;
//   - forme  : ce qui reste visible (coins, fondu, transparence).
// Le contour fait ainsi partie de la webcam : il la suit quand on la déplace, l'agrandit ou la cache.
//
// Un filtre appartient à la source, pas à la scène : la même webcam a donc le même habillage partout.
// Le choix est écrit dans le filtre lui-même : OBS le garde avec ses scènes, sans fichier à part.

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strconv"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

type Decor struct {
	Border  int    `json:"border"`  // épaisseur du contour, en millièmes du petit côté visible
	Color   string `json:"color"`   // du contour, #rrggbb
	Radius  int    `json:"radius"`  // coins arrondis, en % du petit côté : 50 = rond
	Fade    int    `json:"fade"`    // bords en fondu, en % du petit côté
	Opacity int    `json:"opacity"` // de toute l'image, 5 à 100
}

var noDecor = Decor{Color: "#ffffff", Opacity: 100}

func (d Decor) valid() bool {
	return d.Border >= 0 && d.Border <= 100 && colorRe.MatchString(d.Color) && d.Radius >= 0 && d.Radius <= 50 && d.Fade >= 0 && d.Fade <= 50 && d.Opacity >= 5 && d.Opacity <= 100
}

func (d Decor) plain() bool { return d.Border == 0 && d.Radius == 0 && d.Fade == 0 && d.Opacity == 100 }

// Les noms de ces filtres se voient dans OBS ; ils servent aussi à les retrouver.
const (
	filterCut   = "Hune 1"
	filterRing  = "Hune 2"
	filterShape = "Hune 3"
)

var decorKinds = []string{"webcam", "image", "web", "media", "screen", "window", "game"}

func canDecorate(kind string) bool { return slices.Contains(decorKinds, kind) }

// frame : la partie visible de la source, et la taille à laquelle elle est vue.
type frame struct {
	sw, sh     int // image dessinée, à la forme de la source entière
	l, t, r, b float64
	aspect     float64 // largeur / hauteur de la partie visible, à l'écran
}

const decorSize = 1920 // grand côté des images dessinées

func (t transform) frame(cw, ch float64) frame {
	sw, sh := t.SourceWidth, t.SourceHeight
	if sw <= 0 || sh <= 0 { // jeu pas encore lancé : il prendra tout l'écran
		sw, sh = cw, ch
	}
	k := min(1, decorSize/max(sw, sh))
	f := frame{sw: max(16, int(math.Round(sw*k))), sh: max(16, int(math.Round(sh*k)))}
	f.l, f.t, f.r, f.b = t.CropLeft/sw, t.CropTop/sh, t.CropRight/sw, t.CropBottom/sh
	if f.l+f.r > 0.99 || f.t+f.b > 0.99 {
		f.l, f.t, f.r, f.b = 0, 0, 0, 0
	}
	f.aspect = sw * (1 - f.l - f.r) / (sh * (1 - f.t - f.b))
	if t.stretched() {
		if r := t.rect(cw, ch); r != nil {
			f.aspect = r.W * cw / (r.H * ch)
		}
	}
	return f
}

// shapes dessine creux, trait et forme. Les distances sont mesurées telles qu'on les voit :
// un contour garde la même épaisseur sur ses quatre côtés, même si l'image est étirée.
func (d Decor) shapes(f frame) (cut, ring, shape image.Image) {
	size := image.Rect(0, 0, f.sw, f.sh)
	c, _ := strconv.ParseUint(d.Color[1:], 16, 32)
	red, green, blue := float64(c>>16&255), float64(c>>8&255), float64(c&255)

	vw, vh := f.aspect, 1.0 // la partie visible, avec 1 pour son petit côté
	if vw < 1 {
		vw, vh = 1, 1/f.aspect
	}
	x0, x1 := f.l*float64(f.sw), (1-f.r)*float64(f.sw)
	y0, y1 := f.t*float64(f.sh), (1-f.b)*float64(f.sh)
	kx, ky := vw/(x1-x0), vh/(y1-y0) // d'un pixel dessiné à cette mesure
	soft := max(kx, ky)              // un pixel de lissage
	border, fade, opacity := float64(d.Border)/1000, float64(d.Fade)/100, float64(d.Opacity)/100
	radius := max(float64(d.Radius)/100, min(0.5, fade))

	cutImg, ringImg, shapeImg := image.NewGray(size), image.NewRGBA(size), image.NewNRGBA(size)
	for y := range f.sh {
		py := (float64(y)+0.5-y0)*ky - vh/2
		qy := math.Abs(py) - vh/2 + radius
		for x := range f.sw {
			px := (float64(x)+0.5-x0)*kx - vw/2
			qx := math.Abs(px) - vw/2 + radius
			// distance au bord, positive à l'intérieur d'un rectangle aux coins arrondis
			in := radius - math.Hypot(max(qx, 0), max(qy, 0)) - min(max(qx, qy), 0)

			alpha := 1.0
			if in < soft || radius > 0 || fade > 0 {
				alpha = clamp01(in/soft + 0.5)
			}
			if radius == 0 && fade == 0 { // bord droit : net, sans rogner le dernier pixel
				alpha = 0
				if in > 0 {
					alpha = 1
				}
			}
			if fade > 0 {
				s := clamp01(in / fade)
				alpha = s * s * (3 - 2*s)
			}
			shapeImg.SetNRGBA(x, y, color.NRGBA{255, 255, 255, byte(math.Round(255 * alpha * opacity))})
			if border > 0 {
				on := clamp01((border-in)/soft + 0.5)
				cutImg.Pix[y*cutImg.Stride+x] = byte(math.Round(255 * (1 - on)))
				ringImg.SetRGBA(x, y, color.RGBA{byte(math.Round(red * on)), byte(math.Round(green * on)), byte(math.Round(blue * on)), 255})
			}
		}
	}
	return cutImg, ringImg, shapeImg
}

func clamp01(v float64) float64 { return min(1, max(0, v)) }

// decorKept : ce que Hune écrit dans son filtre pour s'y retrouver.
type decorKept struct {
	Decor
	Frame string `json:"frame"` // empreinte de ce qui est dessiné
}

func (o *OBS) decorOf(ctx context.Context, source string) (kept decorKept, files []string, found bool) {
	var v struct {
		Filters []struct {
			Name     string `json:"filterName"`
			Settings struct {
				Hune string `json:"hune"`
				Path string `json:"image_path"`
			} `json:"filterSettings"`
		} `json:"filters"`
	}
	if o.Request(ctx, "GetSourceFilterList", map[string]any{"sourceName": source}, &v) != nil {
		return kept, nil, false
	}
	for _, f := range v.Filters {
		if f.Name != filterCut && f.Name != filterRing && f.Name != filterShape {
			continue
		}
		files = append(files, f.Settings.Path)
		if f.Name == filterShape && json.Unmarshal([]byte(f.Settings.Hune), &kept) == nil && kept.valid() {
			found = true
		}
	}
	return kept, files, found
}

// decorate habille une source comme elle est vue dans la scène (coupe et étirement compris).
func (o *OBS) decorate(ctx context.Context, source string, d Decor, t transform) error {
	if !d.valid() {
		return errors.New("habillage invalide")
	}
	if d.Fade > 0 { // un contour se perdrait dans le fondu
		d.Border = 0
	}
	kept, old, had := o.decorOf(ctx, source)
	if d.plain() {
		for _, name := range []string{filterCut, filterRing, filterShape} {
			if err := o.dropFilter(ctx, source, name); err != nil {
				return err
			}
		}
		o.forget(old, nil)
		return nil
	}
	if o.decorDir == "" || !o.here() {
		return errors.New("l’habillage marche seulement avec un OBS ouvert sur ce PC")
	}
	cw, ch, err := o.canvas(ctx)
	if err != nil {
		return err
	}
	f := t.frame(cw, ch)
	what, _ := json.Marshal([]any{source, d, f.sw, f.sh, round4(f.l), round4(f.t), round4(f.r), round4(f.b), math.Round(f.aspect * 100)})
	sum := sha256.Sum256(what)
	mark := hex.EncodeToString(sum[:8])
	if had && kept.Frame == mark && allExist(old) { // rien n'a changé
		return nil
	}

	cut, ring, shape := d.shapes(f)
	type layer struct {
		name, effect string
		img          image.Image
	}
	layers := []layer{{filterShape, "mask_alpha_filter.effect", shape}}
	if d.Border > 0 {
		layers = []layer{{filterCut, "blend_mul_filter.effect", cut}, {filterRing, "blend_add_filter.effect", ring}, layers[0]}
	}
	var files []string
	for i, l := range layers {
		file := filepath.Join(o.decorDir, "decor-"+mark+"-"+strconv.Itoa(i)+".png")
		var b bytes.Buffer
		if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&b, l.img); err != nil {
			return err
		}
		if os.MkdirAll(o.decorDir, 0o700) != nil || safefile.Write(file, b.Bytes(), 0o600) != nil {
			return errors.New("impossible d’enregistrer l’image")
		}
		files = append(files, file)
	}
	if d.Border == 0 {
		for _, name := range []string{filterCut, filterRing} {
			if err := o.dropFilter(ctx, source, name); err != nil {
				return err
			}
		}
	}
	note, _ := json.Marshal(decorKept{d, mark})
	for i, l := range layers {
		// hune : OBS garde les réglages qu'il ne connaît pas, et les rend tels quels
		settings := map[string]any{"type": l.effect, "image_path": filepath.ToSlash(files[i]), "stretch": true, "opacity": 1.0, "color": 0xFFFFFF, "hune": string(note)}
		ref := map[string]any{"sourceName": source, "filterName": l.name, "filterSettings": settings}
		err := o.Request(ctx, "SetSourceFilterSettings", ref, nil)
		if isGone(err) {
			ref["filterKind"] = "mask_filter_v2"
			err = o.Request(ctx, "CreateSourceFilter", ref, nil)
		}
		if err != nil {
			return err
		}
	}
	if d.Border > 0 && had { // un contour ajouté après coup passe avant la forme, qui découpe les coins
		var v struct {
			Filters []struct {
				Name string `json:"filterName"`
			} `json:"filters"`
		}
		if err := o.Request(ctx, "GetSourceFilterList", map[string]any{"sourceName": source}, &v); err != nil {
			return err
		}
		if err := o.Request(ctx, "SetSourceFilterIndex", map[string]any{"sourceName": source, "filterName": filterShape, "filterIndex": len(v.Filters) - 1}, nil); err != nil {
			return err
		}
	}
	o.forget(old, files)
	return nil
}

func (o *OBS) dropFilter(ctx context.Context, source, name string) error {
	err := o.Request(ctx, "RemoveSourceFilter", map[string]any{"sourceName": source, "filterName": name}, nil)
	if isGone(err) {
		return nil
	}
	return err
}

// forget efface les images remplacées, seulement celles que Hune a dessinées dans son dossier.
func (o *OBS) forget(old, kept []string) {
	for _, f := range old {
		f = filepath.FromSlash(f)
		if mine, _ := filepath.Match("decor-*.png", filepath.Base(f)); mine && filepath.Dir(f) == filepath.Clean(o.decorDir) && !slices.Contains(kept, f) {
			_ = os.Remove(f)
		}
	}
}

func allExist(files []string) bool {
	return len(files) > 0 && !slices.ContainsFunc(files, func(f string) bool { _, err := os.Stat(filepath.FromSlash(f)); return err != nil })
}

// redecorate habille un élément à neuf, ou refait son habillage après un changement de forme (d nil).
func (o *OBS) redecorate(ctx context.Context, scene string, id int, source string, d *Decor) error {
	if d == nil {
		kept, _, found := o.decorOf(ctx, source)
		if !found {
			return nil
		}
		d = &kept.Decor
	}
	items, err := o.sceneItems(ctx, scene) // relu : OBS vient peut-être de changer sa place
	if err != nil {
		return err
	}
	for _, it := range items {
		if it.ID == id {
			return o.decorate(ctx, source, *d, it.Transform)
		}
	}
	return nil
}
