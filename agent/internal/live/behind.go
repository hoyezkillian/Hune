package live

// Une photo derrière la personne, à la webcam.
//
//  1. Un filtre d'OBS retire ce qu'il y a derrière elle (« Hune 0 », avant l'habillage) : celui de
//     NVIDIA, celui du module gratuit « Background Removal », ou un vrai fond vert. Hune n'en fournit
//     aucun : il se sert de ceux que cet OBS connaît (GetSourceFilterKindList).
//  2. La photo est une image à part, juste sous la webcam. Hune la recadre à la même forme, avec le
//     même contour et les mêmes coins, puis lui fait suivre la webcam : place, ordre, caché ou montré.
//
// La page n'en voit rien dans la liste des éléments : c'est un réglage de la webcam.
// Le choix est écrit dans l'image elle-même (réglage « hune ») : OBS le garde avec ses scènes.

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	_ "image/gif" // photos lues
	_ "image/jpeg"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"slices"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Behind : ce qui remplace le fond d'une webcam.
type Behind struct {
	Method    string `json:"method"`    // nvidia, ai, green ; none = le fond est déjà retiré ailleurs
	Color     string `json:"color"`     // du fond réel, pour green : green ou blue
	Tolerance int    `json:"tolerance"` // pour green, 1 à 100
}

// BehindChange : Image vide garde la photo en place.
type BehindChange struct {
	Behind
	Image string `json:"image"` // base64, enregistrée par la route
	Off   bool   `json:"off"`
	file  string
}

const filterBack = "Hune 0"

// cutters : les filtres d'OBS qui retirent un fond, par façon de faire.
var cutters = map[string]string{"nvidia": "nv_greenscreen_filter", "ai": "background_removal", "green": "chroma_key_filter_v2"}

func (b Behind) valid() bool {
	return (b.Method == "none" || cutters[b.Method] != "") && (b.Method != "green" || (b.Color == "green" || b.Color == "blue") && b.Tolerance >= 1 && b.Tolerance <= 100)
}

// behindKept : ce que Hune écrit dans l'image pour s'y retrouver.
type behindKept struct {
	Behind
	Source string `json:"source"` // la webcam
	Photo  string `json:"photo"`  // la photo entière
	Mark   string `json:"mark"`   // empreinte de ce qui est dessiné
	input  string
	file   string
}

// cuts : les façons de retirer un fond avec cet OBS. Le fond vert marche partout.
func (o *OBS) cuts(ctx context.Context) []string {
	var v struct {
		Kinds []string `json:"sourceFilterKinds"`
	}
	out := []string{}
	if o.Request(ctx, "GetSourceFilterKindList", nil, &v) != nil {
		return out
	}
	for _, m := range []string{"nvidia", "ai", "green"} {
		if slices.Contains(v.Kinds, cutters[m]) {
			out = append(out, m)
		}
	}
	return out
}

// behinds retrouve les photos posées par Hune, par nom de webcam.
func (o *OBS) behinds(ctx context.Context, inputs []obsInput) map[string]*behindKept {
	out := map[string]*behindKept{}
	if !o.here() {
		return out
	}
	for _, in := range inputs {
		if baseKind(in.Kind) != "image_source" {
			continue
		}
		var v struct {
			Settings struct {
				Hune string `json:"hune"`
				File string `json:"file"`
			} `json:"inputSettings"`
		}
		k := behindKept{input: in.Name}
		if o.Request(ctx, "GetInputSettings", map[string]any{"inputName": in.Name}, &v) != nil || json.Unmarshal([]byte(v.Settings.Hune), &k) != nil || k.Source == "" || !k.valid() {
			continue
		}
		k.file = filepath.FromSlash(v.Settings.File)
		out[k.Source] = &k
	}
	return out
}

func (o *OBS) behindOf(ctx context.Context, source string) (*behindKept, error) {
	inputs, err := o.inputs(ctx)
	if err != nil {
		return nil, err
	}
	return o.behinds(ctx, inputs)[source], nil
}

// setBehind pose, change ou enlève la photo derrière une webcam, dans toutes les scènes où elle est.
func (o *OBS) setBehind(ctx context.Context, scene string, it rawItem, c BehindChange) error {
	old, err := o.behindOf(ctx, it.Name)
	if err != nil {
		return err
	}
	if c.Off {
		if old == nil {
			return nil
		}
		if err := o.Request(ctx, "RemoveInput", map[string]any{"inputName": old.input}, nil); err != nil && !isGone(err) {
			return err
		}
		o.forgetPhoto(old.Photo)
		o.forgetPhoto(old.file)
		return o.dropFilter(ctx, it.Name, filterBack)
	}
	if !c.valid() {
		return errors.New("réglage du fond invalide")
	}
	if o.decorDir == "" || !o.here() {
		return errors.New("le fond marche seulement avec un OBS ouvert sur ce PC")
	}
	next := behindKept{Behind: c.Behind, Source: it.Name, Photo: c.file}
	if old != nil {
		next.input, next.file, next.Mark = old.input, old.file, old.Mark
		if next.Photo == "" {
			next.Photo = old.Photo
		}
	}
	if next.Photo == "" {
		return errors.New("choisis d’abord une photo")
	}
	if err := o.cut(ctx, it.Name, c.Behind, old); err != nil {
		return err
	}
	if err := o.drawBehind(ctx, scene, it, &next); err != nil {
		return err
	}
	if old != nil && old.Photo != next.Photo {
		o.forgetPhoto(old.Photo)
	}
	names, _, err := o.sceneNames(ctx)
	if err != nil {
		return err
	}
	for _, name := range names {
		if err := o.followBehind(ctx, name, &next); err != nil {
			return err
		}
	}
	return nil
}

// cut pose le filtre qui retire le fond, en premier : l'habillage passe après.
func (o *OBS) cut(ctx context.Context, source string, b Behind, old *behindKept) error {
	if b.Method != "none" && !slices.Contains(o.cuts(ctx), b.Method) {
		return errors.New("cet OBS ne sait pas encore retirer le fond ainsi : installe d’abord ce qu’il faut, puis relance OBS")
	}
	if old == nil || old.Method != b.Method {
		if err := o.dropFilter(ctx, source, filterBack); err != nil {
			return err
		}
	}
	if b.Method == "none" {
		return nil
	}
	settings := map[string]any{}
	if b.Method == "green" {
		settings = map[string]any{"key_color_type": b.Color, "similarity": b.Tolerance * 10, "smoothness": 80, "spill": 100}
	}
	ref := map[string]any{"sourceName": source, "filterName": filterBack, "filterSettings": settings}
	err := o.Request(ctx, "SetSourceFilterSettings", ref, nil)
	if isGone(err) {
		ref["filterKind"] = cutters[b.Method]
		if err = o.Request(ctx, "CreateSourceFilter", ref, nil); err != nil {
			return err
		}
		err = o.Request(ctx, "SetSourceFilterIndex", map[string]any{"sourceName": source, "filterName": filterBack, "filterIndex": 0}, nil)
	}
	return err
}

// drawBehind recadre la photo à la forme de la webcam, avec son habillage, et la donne à OBS.
func (o *OBS) drawBehind(ctx context.Context, scene string, it rawItem, k *behindKept) error {
	cw, ch, err := o.canvas(ctx)
	if err != nil {
		return err
	}
	kept, _, found := o.decorOf(ctx, it.Name)
	d := noDecor
	if found {
		d = kept.Decor
	}
	aspect := it.Transform.frame(cw, ch).aspect
	if !(aspect > 0.05 && aspect < 20) {
		aspect = 16.0 / 9
	}
	const side = 1280
	f := frame{sw: side, sh: max(16, int(math.Round(side/aspect))), aspect: aspect}
	if aspect < 1 {
		f.sw, f.sh = max(16, int(math.Round(side*aspect))), side
	}
	what, _ := json.Marshal([]any{k.Photo, d, f.sw, f.sh})
	sum := sha256.Sum256(what)
	mark := hex.EncodeToString(sum[:8])
	if k.input != "" && k.Mark == mark && allExist([]string{k.file}) {
		return o.set(ctx, k.input, map[string]any{"hune": k.note()})
	}
	b, err := os.ReadFile(k.Photo)
	if err != nil {
		return errors.New("la photo n’est plus là : choisis-la de nouveau")
	}
	if c, _, err := image.DecodeConfig(bytes.NewReader(b)); err != nil || c.Width < 1 || c.Height < 1 || c.Width*c.Height > 50_000_000 {
		return errors.New("image illisible ou trop grande")
	}
	photo, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return errors.New("image illisible")
	}
	var out bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&out, d.dress(photo, f)); err != nil {
		return err
	}
	file := filepath.Join(o.decorDir, "decor-fond-"+mark+".png")
	if os.MkdirAll(o.decorDir, 0o700) != nil || safefile.Write(file, out.Bytes(), 0o600) != nil {
		return errors.New("impossible d’enregistrer l’image")
	}
	before := k.file
	k.Mark, k.file = mark, file
	settings := map[string]any{"file": filepath.ToSlash(file), "hune": k.note()}
	if k.input != "" {
		err = o.set(ctx, k.input, settings)
	} else {
		for i := 1; ; i++ {
			k.input = numbered(i18n.T("Fond")+" - "+k.Source, i)
			err = o.Request(ctx, "CreateInput", map[string]any{"sceneName": scene, "inputName": k.input, "inputKind": "image_source", "inputSettings": settings, "sceneItemEnabled": false}, nil)
			if !isTaken(err) || i >= 100 {
				break
			}
		}
	}
	if err == nil && before != file {
		o.forgetPhoto(before)
	}
	return err
}

func (k *behindKept) note() string { b, _ := json.Marshal(k); return string(b) }

// dress pose la photo dans la forme de la webcam. Le contour est dessiné ici aussi : celui de la
// webcam ne se voit que là où il reste la personne.
func (d Decor) dress(photo image.Image, f frame) image.Image {
	b := photo.Bounds()
	w, h := float64(b.Dx()), float64(b.Dy())
	crop := b // la photo remplit tout, coupée au milieu
	if w/h > f.aspect {
		cut := int((w - h*f.aspect) / 2)
		crop = image.Rect(b.Min.X+cut, b.Min.Y, b.Max.X-cut, b.Max.Y)
	} else {
		cut := int((h - w/f.aspect) / 2)
		crop = image.Rect(b.Min.X, b.Min.Y+cut, b.Max.X, b.Max.Y-cut)
	}
	flat := image.NewRGBA(image.Rect(0, 0, f.sw, f.sh))
	draw.Draw(flat, flat.Bounds(), image.Black, image.Point{}, draw.Src) // une photo transparente ne laisse pas voir le jeu
	draw.ApproxBiLinear.Scale(flat, flat.Bounds(), photo, crop, draw.Over, nil)
	if d.plain() {
		return flat
	}
	cutImg, ringImg, shapeImg := d.shapes(f)
	cut, ring, shape := cutImg.(*image.Gray), ringImg.(*image.RGBA), shapeImg.(*image.NRGBA)
	out := image.NewNRGBA(flat.Bounds())
	for y := range f.sh {
		for x := range f.sw {
			p := flat.RGBAAt(x, y)
			if d.Border > 0 {
				keep, line := int(cut.GrayAt(x, y).Y), ring.RGBAAt(x, y)
				mix := func(a, b uint8) uint8 { return uint8(min(255, int(a)*keep/255+int(b))) }
				p = color.RGBA{mix(p.R, line.R), mix(p.G, line.G), mix(p.B, line.B), 255}
			}
			out.SetNRGBA(x, y, color.NRGBA{p.R, p.G, p.B, shape.NRGBAAt(x, y).A})
		}
	}
	return out
}

// followBehind remet la photo juste sous sa webcam, à la même place, visible en même temps qu'elle.
// Elle n'écrit rien quand tout y est déjà : la page l'appelle à chaque lecture.
func (o *OBS) followBehind(ctx context.Context, scene string, k *behindKept) error {
	items, err := o.sceneItems(ctx, scene)
	if err != nil {
		return err
	}
	cam := slices.IndexFunc(items, func(r rawItem) bool { return r.Name == k.Source })
	if cam < 0 {
		return nil
	}
	cw, ch, err := o.canvas(ctx)
	if err != nil {
		return err
	}
	at := slices.IndexFunc(items, func(r rawItem) bool { return r.Name == k.input })
	if at < 0 {
		var v struct {
			ID int `json:"sceneItemId"`
		}
		if err := o.Request(ctx, "CreateSceneItem", map[string]any{"sceneName": scene, "sourceName": k.input, "sceneItemEnabled": false}, &v); err != nil {
			return err
		}
		if items, err = o.sceneItems(ctx, scene); err != nil {
			return err
		}
		cam = slices.IndexFunc(items, func(r rawItem) bool { return r.Name == k.Source })
		if at = slices.IndexFunc(items, func(r rawItem) bool { return r.ID == v.ID }); at < 0 || cam < 0 {
			return nil
		}
	}
	webcam, photo := items[cam], items[at]
	ref := func(key string, value any) map[string]any {
		return map[string]any{"sceneName": scene, "sceneItemId": photo.ID, key: value}
	}
	want, now := webcam.Transform.rect(cw, ch), photo.Transform.rect(cw, ch)
	if want != nil && (now == nil || !photo.Transform.stretched() || math.Abs(want.X-now.X)+math.Abs(want.Y-now.Y)+math.Abs(want.W-now.W)+math.Abs(want.H-now.H) > 0.002) {
		stretch := true
		if err := o.Request(ctx, "SetSceneItemTransform", ref("sceneItemTransform", photo.Transform.place(*want, &Crop{}, &stretch, cw, ch)), nil); err != nil {
			return err
		}
	}
	under := cam - 1
	if at < cam && at != under || at > cam {
		if at > cam {
			under = cam
		}
		if err := o.Request(ctx, "SetSceneItemIndex", ref("sceneItemIndex", under), nil); err != nil {
			return err
		}
	}
	show := webcam.Enabled && want != nil // webcam tournée dans OBS : la photo ne suivrait pas
	if show != photo.Enabled {
		return o.Request(ctx, "SetSceneItemEnabled", ref("sceneItemEnabled", show), nil)
	}
	return nil
}

// RemoveItem retire un élément de la scène, et avec une webcam, la photo qui est derrière.
func (o *OBS) RemoveItem(ctx context.Context, scene string, id int) error {
	items, err := o.sceneItems(ctx, scene)
	if err != nil {
		return err
	}
	if i := slices.IndexFunc(items, func(r rawItem) bool { return r.ID == id }); i >= 0 && canDecorate(items[i].kind()) {
		if k, err := o.behindOf(ctx, items[i].Name); err == nil && k != nil {
			for _, r := range items {
				if r.Name == k.input {
					_ = o.Request(ctx, "RemoveSceneItem", map[string]any{"sceneName": scene, "sceneItemId": r.ID}, nil)
				}
			}
		}
	}
	return o.Request(ctx, "RemoveSceneItem", map[string]any{"sceneName": scene, "sceneItemId": id}, nil)
}

// forgetPhoto efface une image du dossier de Hune, jamais une autre.
func (o *OBS) forgetPhoto(file string) {
	if file != "" && o.decorDir != "" && filepath.Dir(file) == filepath.Clean(o.decorDir) {
		_ = os.Remove(file)
	}
}

// dropUnused efface une photo reçue que rien n'utilise, après un échec.
func (m *Module) dropUnused(ctx context.Context, file string) {
	inputs, err := m.obs.inputs(ctx)
	if err != nil {
		return
	}
	for _, k := range m.obs.behinds(ctx, inputs) {
		if k.Photo == file {
			return
		}
	}
	m.obs.forgetPhoto(file)
}

// neighbour : où aller pour passer devant (ou derrière) l'élément suivant que la page montre.
func neighbour(items []rawItem, i, by int, photos map[string]*behindKept) int {
	hidden := func(r rawItem) bool {
		for _, k := range photos {
			if k.input == r.Name {
				return slices.ContainsFunc(items, func(x rawItem) bool { return x.Name == k.Source })
			}
		}
		return false
	}
	mine := ""
	if k := photos[items[i].Name]; k != nil {
		mine = k.input
	}
	to := i + by
	for to >= 0 && to < len(items) && (hidden(items[to]) || items[to].Name == mine) {
		to += by
	}
	if to < 0 || to >= len(items) {
		return i
	}
	// Vers le fond : passer aussi sous la photo de la webcam qu'on dépasse.
	if k := photos[items[to].Name]; by < 0 && k != nil && to > 0 && items[to-1].Name == k.input {
		to--
	}
	return to
}
