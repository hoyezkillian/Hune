package live

// Les scènes d'OBS, vues simplement : ce que voient les spectateurs, scène par scène.
// Vocabulaire d'OBS : une « source » (input) est une image ou un son (écran, webcam, texte…) ;
// une « scène » contient des « éléments » (scene items), chacun montrant une source à une place.
// Les places sont échangées avec la page en fractions de l'image (0 à 1), pas en pixels.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strconv"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Rect : place d'un élément, en fractions de l'image.
type Rect struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

type SceneItem struct {
	ID      int      `json:"id"`
	Name    string   `json:"name"`
	Kind    string   `json:"kind"` // screen, game, window, webcam, text, image, web, color, media, audio, scene, group, other
	Visible bool     `json:"visible"`
	Rect    *Rect    `json:"rect"`   // nil si l'élément est tourné ou sans image
	Ratio   float64  `json:"ratio"`  // largeur / hauteur de la source, 0 si inconnue
	Shared  []string `json:"shared"` // autres scènes qui montrent la même source
	// Crop : ce qui est coupé sur chaque bord, en fractions de la source, tel qu'on le voit.
	Crop      Crop      `json:"crop"`
	Stretched bool      `json:"stretched"` // l'image est déformée pour remplir son cadre
	Chat      *ChatLook `json:"chat"`      // le chat Twitch posé par Hune (chat.go)
	Decor     *Decor    `json:"decor"`     // contour, coins, fondu (decor.go) ; nil si OBS ne peut pas en poser
	Behind    *Behind   `json:"behind"`    // la photo derrière une webcam (behind.go)
}

type Crop struct {
	L float64 `json:"l"`
	T float64 `json:"t"`
	R float64 `json:"r"`
	B float64 `json:"b"`
}

func (c Crop) valid() bool {
	for _, v := range []float64{c.L, c.T, c.R, c.B} {
		if math.IsNaN(v) || v < 0 {
			return false
		}
	}
	return c.L+c.R <= 0.99 && c.T+c.B <= 0.99
}

type Scene struct {
	Name  string      `json:"name"`
	Items []SceneItem `json:"items"` // du premier plan vers le fond
}

type Sound struct {
	Name   string  `json:"name"`
	Kind   string  `json:"kind"` // mic, desktop, media
	Muted  bool    `json:"muted"`
	Volume float64 `json:"volume"` // 0 à 100
}

type OBSState struct {
	Connected   bool     `json:"connected"`
	Error       string   `json:"error"`
	Running     bool     `json:"running"` // OBS est ouvert sur ce PC (lu seulement quand il n'est pas branché)
	Window      string   `json:"window"`  // fenêtre d'OBS sur ce PC : shown, hidden ou "" (window_windows.go)
	Streaming   bool     `json:"streaming"`
	Video       bool     `json:"video"` // la page peut lire la caméra virtuelle d'OBS (video.go)
	Width       int      `json:"width"`
	Height      int      `json:"height"`
	Current     string   `json:"current"`
	Scenes      []Scene  `json:"scenes"`
	Sounds      []Sound  `json:"sounds"`
	Transition  string   `json:"transition"`
	Transitions []string `json:"transitions"`
	Kinds       []string `json:"kinds"` // ce qu'on peut ajouter avec cet OBS
	// Favorites : gardées par Hune, donc connues même quand OBS est fermé (plan.go)
	Favorites []string `json:"favorites"`
	// Cuts : façons de retirer le fond d'une webcam avec cet OBS (behind.go)
	Cuts []string `json:"cuts"`
}

// sourceKind relie un genre simple (« écran ») aux types internes d'OBS, qui changent selon le système.
// prop : réglage qui porte le choix (quel écran, quelle fenêtre, quelle webcam).
type sourceKind struct{ kind, obs, prop string }

var sourceKinds = []sourceKind{
	{"screen", "monitor_capture", "monitor_id"},  // Windows
	{"screen", "screen_capture", "display_uuid"}, // macOS
	{"screen", "xshm_input", "screen"},           // Linux (X11)
	{"game", "game_capture", "window"},
	{"window", "window_capture", "window"},
	{"window", "xcomposite_input", "capture_window"},
	{"webcam", "dshow_input", "video_device_id"},
	{"webcam", "macos-avcapture", "device"},
	{"webcam", "av_capture_input", "device"},
	{"webcam", "v4l2_input", "device_id"},
	{"text", "text_gdiplus", ""},
	{"text", "text_ft2_source", ""},
	{"image", "image_source", ""},
	{"web", "browser_source", ""},
	{"color", "color_source", ""},
	{"media", "ffmpeg_source", ""},
	{"media", "vlc_source", ""},
	{"image", "slideshow", ""},
}

// Ce que la page propose d'ajouter, dans l'ordre d'affichage.
var addable = []string{"screen", "game", "window", "webcam", "text", "image", "web"}

var versionSuffix = regexp.MustCompile(`_v(\d+)$`)

// baseKind retire le numéro de version d'OBS : text_gdiplus_v3 → text_gdiplus.
func baseKind(k string) string { return versionSuffix.ReplaceAllString(k, "") }

func findKind(obsKind string) sourceKind {
	b := baseKind(obsKind)
	for _, k := range sourceKinds {
		if k.obs == b {
			return k
		}
	}
	return sourceKind{}
}

// choiceKind : comme findKind, avec les sons dont on choisit l'appareil (micro, casque, enceintes).
func choiceKind(obsKind string) sourceKind {
	if k := findKind(obsKind); k.kind != "" {
		return k
	}
	b := baseKind(obsKind)
	switch kind := soundKind(obsKind); {
	case b == "wasapi_process_output_capture": // le son d'un seul logiciel
		return sourceKind{"window", b, "window"}
	case b != "sck_audio_capture" && (kind == "mic" || kind == "desktop"):
		return sourceKind{kind, b, "device_id"}
	}
	return sourceKind{}
}

// soundKind : genre de son, "" si la source n'est pas à montrer dans le mélangeur.
func soundKind(obsKind string) string {
	switch b := baseKind(obsKind); {
	case strings.HasSuffix(b, "_input_capture"): // wasapi, pulse, coreaudio
		return "mic"
	case strings.HasSuffix(b, "_output_capture"), b == "sck_audio_capture":
		return "desktop"
	case b == "ffmpeg_source", b == "vlc_source":
		return "media"
	}
	return ""
}

type transform struct {
	SourceWidth  float64 `json:"sourceWidth"`
	SourceHeight float64 `json:"sourceHeight"`
	PositionX    float64 `json:"positionX"`
	PositionY    float64 `json:"positionY"`
	Rotation     float64 `json:"rotation"`
	ScaleX       float64 `json:"scaleX"`
	ScaleY       float64 `json:"scaleY"`
	Alignment    int     `json:"alignment"`
	BoundsType   string  `json:"boundsType"`
	BoundsAlign  int     `json:"boundsAlignment"`
	BoundsWidth  float64 `json:"boundsWidth"`
	BoundsHeight float64 `json:"boundsHeight"`
	CropLeft     float64 `json:"cropLeft"`
	CropRight    float64 `json:"cropRight"`
	CropTop      float64 `json:"cropTop"`
	CropBottom   float64 `json:"cropBottom"`
}

// Alignements d'OBS : des bits, 0 = centré.
const (
	alignLeft = 1 << iota
	alignRight
	alignTop
	alignBottom
)

func (t transform) size() (w, h float64) {
	return max(0, t.SourceWidth-t.CropLeft-t.CropRight), max(0, t.SourceHeight-t.CropTop-t.CropBottom)
}

// crop : une image en miroir a sa droite dans OBS à notre gauche.
func (t transform) crop() Crop {
	if t.SourceWidth <= 0 || t.SourceHeight <= 0 {
		return Crop{}
	}
	c := Crop{L: round4(t.CropLeft / t.SourceWidth), T: round4(t.CropTop / t.SourceHeight), R: round4(t.CropRight / t.SourceWidth), B: round4(t.CropBottom / t.SourceHeight)}
	return c.flip(t)
}

func (c Crop) flip(t transform) Crop {
	if t.ScaleX < 0 {
		c.L, c.R = c.R, c.L
	}
	if t.ScaleY < 0 {
		c.T, c.B = c.B, c.T
	}
	return c
}

// stretched : largeur et hauteur ne sont plus agrandies pareil (à 1 % près).
func (t transform) stretched() bool {
	if t.BoundsType == "OBS_BOUNDS_STRETCH" {
		return true
	}
	x, y := math.Abs(t.ScaleX), math.Abs(t.ScaleY)
	return math.Abs(x-y) > 0.01*max(x, y)
}

// place pose l'élément dans un cadre (Rect.place), en gardant son miroir, sa coupe et sa déformation
// sauf si on en donne d'autres.
func (t transform) place(at Rect, crop *Crop, stretch *bool, cw, ch float64) map[string]any {
	m := at.place(cw, ch)
	m["scaleX"], m["scaleY"] = math.Copysign(1, t.ScaleX), math.Copysign(1, t.ScaleY)
	if on := t.stretched(); stretch != nil && *stretch || stretch == nil && on {
		m["boundsType"] = "OBS_BOUNDS_STRETCH"
	}
	if crop != nil && t.SourceWidth > 0 && t.SourceHeight > 0 {
		c := crop.flip(t)
		m["cropLeft"], m["cropRight"] = math.Round(c.L*t.SourceWidth), math.Round(c.R*t.SourceWidth)
		m["cropTop"], m["cropBottom"] = math.Round(c.T*t.SourceHeight), math.Round(c.B*t.SourceHeight)
	}
	return m
}

// anchor : début d'une zone de taille size, accrochée au point pos selon l'alignement.
func anchor(pos, size float64, align, start, end int) float64 {
	switch {
	case align&start != 0:
		return pos
	case align&end != 0:
		return pos - size
	}
	return pos - size/2
}

// rect calcule la place réelle de l'image, en fractions de l'image d'OBS.
func (t transform) rect(cw, ch float64) *Rect {
	if math.Abs(t.Rotation) > 0.01 || cw <= 0 || ch <= 0 {
		return nil
	}
	sw, sh := t.size()
	w, h := sw*math.Abs(t.ScaleX), sh*math.Abs(t.ScaleY)
	bounded := t.BoundsType != "" && t.BoundsType != "OBS_BOUNDS_NONE"
	if bounded {
		w, h = t.BoundsWidth, t.BoundsHeight
	}
	if w <= 0 || h <= 0 {
		return nil
	}
	x := anchor(t.PositionX, w, t.Alignment, alignLeft, alignRight)
	y := anchor(t.PositionY, h, t.Alignment, alignTop, alignBottom)
	if !bounded { // image en miroir : OBS la dessine de l'autre côté du point d'accroche
		if t.ScaleX < 0 {
			x = 2*t.PositionX - x - w
		}
		if t.ScaleY < 0 {
			y = 2*t.PositionY - y - h
		}
	}
	sw, sh = sw*math.Abs(t.ScaleX), sh*math.Abs(t.ScaleY)
	if t.BoundsType == "OBS_BOUNDS_SCALE_INNER" && sw > 0 && sh > 0 { // l'image tient dans le cadre sans être déformée
		k := min(w/sw, h/sh)
		iw, ih := sw*k, sh*k
		x = anchorIn(x, w, iw, t.BoundsAlign, alignLeft, alignRight)
		y = anchorIn(y, h, ih, t.BoundsAlign, alignTop, alignBottom)
		w, h = iw, ih
	}
	return &Rect{X: round4(x / cw), Y: round4(y / ch), W: round4(w / cw), H: round4(h / ch)}
}

func anchorIn(pos, box, size float64, align, start, end int) float64 {
	switch {
	case align&start != 0:
		return pos
	case align&end != 0:
		return pos + box - size
	}
	return pos + (box-size)/2
}

func round4(v float64) float64 { return math.Round(v*10000) / 10000 }

func (r Rect) valid() bool {
	for _, v := range []float64{r.X, r.Y, r.W, r.H} {
		if math.IsNaN(v) || math.Abs(v) > 5 {
			return false
		}
	}
	return r.W >= 0.01 && r.H >= 0.01
}

// place pose un élément dans un cadre : l'image y tient entière, sans être déformée,
// et se colle au bord le plus proche (une webcam dans un coin reste dans son coin).
func (r Rect) place(cw, ch float64) map[string]any {
	align := 0
	if c := r.X + r.W/2; c < 0.4 {
		align |= alignLeft
	} else if c > 0.6 {
		align |= alignRight
	}
	if c := r.Y + r.H/2; c < 0.4 {
		align |= alignTop
	} else if c > 0.6 {
		align |= alignBottom
	}
	return map[string]any{
		"positionX": r.X * cw, "positionY": r.Y * ch, "alignment": alignLeft | alignTop, "rotation": 0,
		"boundsType": "OBS_BOUNDS_SCALE_INNER", "boundsAlignment": align,
		"boundsWidth": max(1, r.W*cw), "boundsHeight": max(1, r.H*ch),
	}
}

// ── Lecture ──

type rawItem struct {
	ID        int       `json:"sceneItemId"`
	Index     int       `json:"sceneItemIndex"`
	Enabled   bool      `json:"sceneItemEnabled"`
	Name      string    `json:"sourceName"`
	Type      string    `json:"sourceType"`
	InputKind string    `json:"inputKind"`
	IsGroup   bool      `json:"isGroup"`
	Transform transform `json:"sceneItemTransform"`
}

func (o *OBS) canvas(ctx context.Context) (w, h float64, err error) {
	var v struct {
		W float64 `json:"baseWidth"`
		H float64 `json:"baseHeight"`
	}
	err = o.Request(ctx, "GetVideoSettings", nil, &v)
	return v.W, v.H, err
}

// sceneNames : dans l'ordre affiché par OBS (le protocole les donne à l'envers).
func (o *OBS) sceneNames(ctx context.Context) (names []string, current string, err error) {
	var v struct {
		Current string `json:"currentProgramSceneName"`
		Scenes  []struct {
			Name string `json:"sceneName"`
		} `json:"scenes"`
	}
	if err := o.Request(ctx, "GetSceneList", nil, &v); err != nil {
		return nil, "", err
	}
	for _, s := range v.Scenes {
		names = append(names, s.Name)
	}
	slices.Reverse(names)
	return names, v.Current, nil
}

func (o *OBS) sceneItems(ctx context.Context, scene string) ([]rawItem, error) {
	var v struct {
		Items []rawItem `json:"sceneItems"`
	}
	err := o.Request(ctx, "GetSceneItemList", map[string]any{"sceneName": scene}, &v)
	return v.Items, err
}

type obsInput struct {
	Name string `json:"inputName"`
	Kind string `json:"inputKind"`
}

func (o *OBS) inputs(ctx context.Context) ([]obsInput, error) {
	var v struct {
		Inputs []obsInput `json:"inputs"`
	}
	err := o.Request(ctx, "GetInputList", nil, &v)
	return v.Inputs, err
}

// kinds associe chaque genre simple au type d'OBS à créer (la version la plus récente).
func (o *OBS) kinds(ctx context.Context) (map[string]string, error) {
	var v struct {
		Kinds []string `json:"inputKinds"`
	}
	if err := o.Request(ctx, "GetInputKindList", nil, &v); err != nil {
		return nil, err
	}
	version := func(k string) int {
		if m := versionSuffix.FindStringSubmatch(k); m != nil {
			n, _ := strconv.Atoi(m[1])
			return n
		}
		return 1
	}
	out := map[string]string{}
	for _, k := range sourceKinds { // l'ordre de la table décide entre deux types du même genre
		if out[k.kind] != "" {
			continue
		}
		best := ""
		for _, have := range v.Kinds {
			if baseKind(have) == k.obs && (best == "" || version(have) > version(best)) {
				best = have
			}
		}
		if best != "" {
			out[k.kind] = best
		}
	}
	return out, nil
}

// State lit tout ce que montre la page Scènes.
func (o *OBS) State(ctx context.Context) (OBSState, error) {
	st := OBSState{Connected: true, Scenes: []Scene{}, Sounds: []Sound{}, Transitions: []string{}, Kinds: []string{}, Cuts: []string{}}
	cw, ch, err := o.canvas(ctx)
	if err != nil {
		return st, err
	}
	st.Width, st.Height = int(cw), int(ch)
	names, current, err := o.sceneNames(ctx)
	if err != nil {
		return st, err
	}
	st.Current = current
	inputs, err := o.inputs(ctx)
	if err != nil {
		return st, err
	}
	pages, decors := o.pages(ctx, inputs), map[string]*Decor{}
	here, usedIn := o.here(), map[string][]string{}
	photos, photoOf := o.behinds(ctx, inputs), map[string]*behindKept{}
	for _, k := range photos {
		photoOf[k.input] = k
	}
	if here {
		st.Cuts = o.cuts(ctx)
	}
	for _, name := range names {
		raw, err := o.sceneItems(ctx, name)
		if isGone(err) { // scène supprimée entre-temps dans OBS
			continue
		} else if err != nil {
			return st, err
		}
		sc := Scene{Name: name, Items: []SceneItem{}}
		in := func(source string) bool {
			return slices.ContainsFunc(raw, func(r rawItem) bool { return r.Name == source })
		}
		for _, r := range slices.Backward(raw) {
			if k := photoOf[r.Name]; k != nil && in(k.Source) { // montrée comme un réglage de sa webcam
				continue
			}
			it := SceneItem{ID: r.ID, Name: r.Name, Visible: r.Enabled, Kind: r.kind(), Shared: []string{}, Crop: r.Transform.crop(), Stretched: r.Transform.stretched()}
			if p := pages[r.Name]; p != nil {
				if it.Kind = p.kind; p.kind == "chat" {
					it.Chat = &p.chat
				}
			}
			if canDecorate(it.Kind) && here {
				d, seen := decors[r.Name]
				if !seen {
					kept, files, found := o.decorOf(ctx, r.Name)
					if !found {
						kept.Decor = noDecor
					} else if !allExist(files) { // images effacées : redessinées
						_ = o.decorate(ctx, r.Name, kept.Decor, r.Transform)
					}
					d = &kept.Decor
					decors[r.Name] = d
				}
				it.Decor = d
			}
			if k := photos[r.Name]; k != nil {
				it.Behind = &k.Behind
				_ = o.followBehind(ctx, name, k) // déplacée dans OBS : la photo la suit
			}
			if w, h := r.Transform.size(); w > 0 && h > 0 {
				it.Ratio = round4(w / h)
			}
			if it.Kind != "audio" {
				it.Rect = r.Transform.rect(cw, ch)
			}
			if !slices.Contains(usedIn[r.Name], name) {
				usedIn[r.Name] = append(usedIn[r.Name], name)
			}
			sc.Items = append(sc.Items, it)
		}
		st.Scenes = append(st.Scenes, sc)
	}
	for i := range st.Scenes {
		for j := range st.Scenes[i].Items {
			it := &st.Scenes[i].Items[j]
			for _, other := range usedIn[it.Name] {
				if other != st.Scenes[i].Name {
					it.Shared = append(it.Shared, other)
				}
			}
		}
	}

	for _, in := range inputs {
		kind := soundKind(in.Kind)
		if kind == "" {
			continue
		}
		var mute struct {
			Muted bool `json:"inputMuted"`
		}
		var vol struct {
			Mul float64 `json:"inputVolumeMul"`
		}
		ref := map[string]any{"inputName": in.Name}
		if o.Request(ctx, "GetInputMute", ref, &mute) != nil || o.Request(ctx, "GetInputVolume", ref, &vol) != nil {
			continue
		}
		st.Sounds = append(st.Sounds, Sound{Name: in.Name, Kind: kind, Muted: mute.Muted, Volume: volumePercent(vol.Mul)})
	}

	var tr struct {
		Current string `json:"currentSceneTransitionName"`
		List    []struct {
			Name string `json:"transitionName"`
		} `json:"transitions"`
	}
	if err := o.Request(ctx, "GetSceneTransitionList", nil, &tr); err != nil {
		return st, err
	}
	st.Transition = tr.Current
	for _, t := range tr.List {
		st.Transitions = append(st.Transitions, t.Name)
	}
	kinds, err := o.kinds(ctx)
	if err != nil {
		return st, err
	}
	for _, k := range addable {
		if kinds[k] != "" {
			st.Kinds = append(st.Kinds, k)
		}
		for _, served := range []string{"chat", "challenge"} {
			if k == "webcam" && kinds["web"] != "" && o.canServe(served) {
				st.Kinds = append(st.Kinds, served)
			}
		}
	}
	var stream struct {
		Active bool `json:"outputActive"`
	}
	err = o.Request(ctx, "GetStreamStatus", nil, &stream)
	st.Streaming = stream.Active
	return st, err
}

func (r rawItem) kind() string {
	switch {
	case r.IsGroup:
		return "group"
	case r.Type == "OBS_SOURCE_TYPE_SCENE":
		return "scene"
	}
	if k := findKind(r.InputKind); k.kind != "" {
		return k.kind
	}
	if soundKind(r.InputKind) != "" {
		return "audio"
	}
	return "other"
}

// Volume : l'oreille n'est pas linéaire, on utilise une courbe cubique (100 % = 0 dB).
func volumePercent(mul float64) float64 { return math.Round(min(1, math.Cbrt(max(0, mul))) * 100) }
func volumeMul(percent float64) float64 {
	p := min(100, max(0, percent)) / 100
	return p * p * p
}

// Shot : image d'une scène, telle que les spectateurs la voient (data:image/jpeg;base64,…).
func (o *OBS) Shot(ctx context.Context, scene string, width int) (string, error) {
	var v struct {
		Data string `json:"imageData"`
	}
	err := o.Request(ctx, "GetSourceScreenshot", map[string]any{
		"sourceName": scene, "imageFormat": "jpg", "imageWidth": min(1280, max(160, width)), "imageCompressionQuality": 82,
	}, &v)
	return v.Data, err
}

// ── Choisir l'écran, la fenêtre, la webcam ──

// Screen : place d'un écran sur le bureau, en pixels.
type Screen struct {
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h"`
}

type Choice struct {
	Value   any     `json:"value"`
	Label   string  `json:"label"`
	Detail  string  `json:"detail"`
	Current bool    `json:"current"`
	Screen  *Screen `json:"screen"` // place de l'écran sur le bureau, pour dessiner le plan
}

type SourceDetail struct {
	Kind    string   `json:"kind"`
	Choices []Choice `json:"choices"`
	Text    string   `json:"text"`
	Color   string   `json:"color"` // couleur du texte, #rrggbb
	URL     string   `json:"url"`
}

func (o *OBS) Detail(ctx context.Context, source string) (SourceDetail, error) {
	d := SourceDetail{Choices: []Choice{}}
	var s struct {
		Kind     string         `json:"inputKind"`
		Settings map[string]any `json:"inputSettings"`
	}
	if err := o.Request(ctx, "GetInputSettings", map[string]any{"inputName": source}, &s); err != nil {
		return d, err
	}
	k := choiceKind(s.Kind)
	d.Kind = k.kind
	if k.kind == "text" {
		d.Color = readColor(s.Settings[colorProps(s.Kind)[0]])
	}
	d.Text, _ = s.Settings["text"].(string)
	d.URL, _ = s.Settings["url"].(string)
	if k.prop == "" || (k.obs == "v4l2_input" && o.noLinuxWebcam()) {
		return d, nil
	}
	var v struct {
		Items []struct {
			Name    string `json:"itemName"`
			Enabled bool   `json:"itemEnabled"`
			Value   any    `json:"itemValue"`
		} `json:"propertyItems"`
	}
	if err := o.Request(ctx, "GetInputPropertiesListPropertyItems", map[string]any{"inputName": source, "propertyName": k.prop}, &v); err != nil {
		return d, err
	}
	current := s.Settings[k.prop]
	device := k.kind == "mic" || k.kind == "desktop"
	if device && current == nil {
		current = "default"
	}
	if k.kind == "game" {
		auto := s.Settings["capture_mode"] != "window"
		d.Choices = append(d.Choices, Choice{Value: "", Label: "Détection automatique", Detail: "le jeu en plein écran", Current: auto})
		if auto {
			current = nil
		}
	}
	for _, it := range v.Items {
		if it.Value == nil || it.Value == "" || it.Value == "DUMMY" || it.Value == float64(-1) { // « [Choisir un écran] »
			continue
		}
		if !it.Enabled && it.Value != current {
			continue
		}
		c := Choice{Value: it.Value, Label: it.Name, Current: current != nil && it.Value == current}
		if device && it.Value == "default" {
			c.Label, c.Detail = "Par défaut", "celui choisi dans Windows"
			if runtime.GOOS != "windows" {
				c.Detail = "celui du système"
			}
		}
		switch k.kind {
		case "screen":
			c.Screen, c.Detail = parseScreen(it.Name)
		case "window", "game":
			c.Label, c.Detail = parseWindow(it.Name)
		}
		d.Choices = append(d.Choices, c)
	}
	if k.kind == "screen" {
		nameScreens(d.Choices)
	}
	if k.kind == "webcam" { // les caméras virtuelles en dernier
		slices.SortStableFunc(d.Choices, func(a, b Choice) int { return virtual(a.Label) - virtual(b.Label) })
	}
	return d, nil
}

// noLinuxWebcam : sous Linux, demander la liste des webcams fait planter OBS quand il n'y en a
// aucune (défaut de son module v4l2, vu avec OBS 30). On vérifie donc avant, si OBS est sur ce PC.
func (o *OBS) noLinuxWebcam() bool {
	o.mu.Lock()
	addr := o.addr
	o.mu.Unlock()
	if runtime.GOOS != "linux" || !onThisPC(addr) {
		return false
	}
	found, _ := filepath.Glob("/dev/video*")
	return len(found) == 0
}

func onThisPC(addr string) bool {
	host, _, _ := net.SplitHostPort(addr)
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

func virtual(name string) int {
	if strings.Contains(strings.ToLower(name), "virtual") {
		return 1
	}
	return 0
}

var screenRe = regexp.MustCompile(`^(.*?)[:\s(]*(\d+)x(\d+) @ (-?\d+),(-?\d+)`)

// parseScreen lit « DELL U2720Q: 2560x1440 @ 0,0 (Écran principal) ».
func parseScreen(name string) (*Screen, string) {
	m := screenRe.FindStringSubmatch(name)
	if m == nil {
		return nil, ""
	}
	n := func(i int) int { v, _ := strconv.Atoi(m[i]); return v }
	s := &Screen{X: n(4), Y: n(5), W: n(2), H: n(3)}
	detail := fmt.Sprintf("%d × %d", s.W, s.H)
	if m[1] != "" {
		detail = m[1] + " · " + detail
	}
	return s, detail
}

// nameScreens donne un nom parlant à chaque écran, d'après sa place par rapport au principal
// (sous Windows, l'écran principal est toujours celui qui commence en 0,0).
func nameScreens(list []Choice) {
	var main *Screen
	for _, c := range list {
		if c.Screen != nil && c.Screen.X == 0 && c.Screen.Y == 0 {
			main = c.Screen
			break
		}
	}
	if main == nil {
		return
	}
	seen := map[string]int{}
	for i := range list {
		s := list[i].Screen
		if s == nil {
			continue
		}
		label := ""
		switch {
		case s.X == main.X && s.Y == main.Y:
			label = "Écran principal"
		case s.X >= main.W:
			label = "Écran de droite"
		case s.X+s.W <= 0:
			label = "Écran de gauche"
		case s.Y+s.H <= 0:
			label = "Écran du dessus"
		case s.Y >= main.H:
			label = "Écran du dessous"
		default:
			label = "Autre écran"
		}
		if seen[label]++; seen[label] > 1 {
			label += " " + strconv.Itoa(seen[label])
		}
		list[i].Label = label
	}
}

var windowRe = regexp.MustCompile(`^\[([^\]]+)\]: (.*)$`)

// parseWindow : « [chrome.exe]: YouTube » → « YouTube », « chrome ».
func parseWindow(name string) (label, detail string) {
	m := windowRe.FindStringSubmatch(name)
	if m == nil {
		return name, ""
	}
	exe := strings.TrimSuffix(m[1], ".exe")
	if strings.TrimSpace(m[2]) == "" {
		return exe, ""
	}
	return m[2], exe
}

// Choose règle quel écran, quelle fenêtre ou quelle webcam la source montre.
func (o *OBS) Choose(ctx context.Context, source string, value any) error {
	switch value.(type) {
	case string, float64:
	default:
		return errors.New("choix invalide")
	}
	var s struct {
		Kind string `json:"inputKind"`
	}
	if err := o.Request(ctx, "GetInputSettings", map[string]any{"inputName": source}, &s); err != nil {
		return err
	}
	k := choiceKind(s.Kind)
	if k.prop == "" {
		return errors.New("rien à choisir pour cet élément")
	}
	set := map[string]any{k.prop: value}
	if k.kind == "game" {
		set["capture_mode"] = "window"
		if value == "" {
			set = map[string]any{"capture_mode": "any_fullscreen"}
		}
	}
	return o.set(ctx, source, set)
}

func (o *OBS) set(ctx context.Context, source string, settings map[string]any) error {
	return o.Request(ctx, "SetInputSettings", map[string]any{"inputName": source, "inputSettings": settings, "overlay": true}, nil)
}

// ── Ajouter ──

var (
	full      = Rect{0, 0, 1, 1}
	corner    = Rect{0.72, 0.7, 0.26, 0.27} // webcam, en bas à droite
	textPlace = Rect{0.1, 0.38, 0.8, 0.24}
	chatPlace = Rect{0.72, 0.04, 0.26, 0.62} // à droite, au-dessus de la webcam

	challengePlace = Rect{0.02, 0.04, 0.4, 0.36}
)

var baseNames = map[string]string{
	"screen": "Écran", "game": "Jeu", "window": "Fenêtre", "webcam": "Webcam",
	"text": "Texte", "image": "Image", "web": "Page web", "chat": "Chat", "challenge": "Défi", "color": "Fond",
}

// NewItem : ce qu'on ajoute à une scène.
type NewItem struct {
	Kind string
	Text string
	URL  string
	File string // image déjà enregistrée sur le PC
	Chat ChatLook
	At   *Rect // place, sinon choisie selon le genre
	Auto bool  // choisir l'écran ou la webcam tout seul (scènes toutes faites)
}

type Added struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	NeedsChoice bool   `json:"needsChoice"` // caché tant qu'on n'a pas choisi quoi montrer
}

var (
	errNoChoice = errors.New("rien à montrer")
	errNoWebcam = errors.New("aucune webcam trouvée : branche-la, puis réessaie")
)

// Add ajoute un élément. Il est créé caché, puis montré une fois réglé : pendant un live,
// personne ne doit voir passer le mauvais écran.
func (o *OBS) Add(ctx context.Context, scene string, n NewItem) (Added, error) {
	kinds, err := o.kinds(ctx)
	if err != nil {
		return Added{}, err
	}
	want := n.Kind
	if want == "chat" || want == "challenge" { // une page web, servie par Hune
		if want = "web"; !o.canServe(n.Kind) {
			return Added{}, errors.New("cet élément se pose seulement dans un OBS ouvert sur ce PC")
		}
	}
	kind := kinds[want]
	if kind == "" {
		return Added{}, errors.New("cet OBS ne sait pas ajouter ça")
	}
	if baseKind(kind) == "v4l2_input" && o.noLinuxWebcam() {
		return Added{}, errNoWebcam
	}
	cw, ch, err := o.canvas(ctx)
	if err != nil {
		return Added{}, err
	}
	items, err := o.sceneItems(ctx, scene)
	if err != nil {
		return Added{}, err
	}
	at := full
	switch {
	case n.At != nil:
		at = *n.At
	case n.Kind == "text":
		at = textPlace
	case n.Kind == "chat":
		at = chatPlace
	case n.Kind == "challenge":
		at = challengePlace
	case n.Kind == "webcam" && slices.ContainsFunc(items, func(r rawItem) bool { return r.kind() != "audio" }):
		at = corner
	}

	// Une webcam ne s'ouvre qu'une fois : on montre la même source dans chaque scène.
	if n.Kind == "webcam" {
		inputs, err := o.inputs(ctx)
		if err != nil {
			return Added{}, err
		}
		for _, in := range inputs {
			if findKind(in.Kind).kind != "webcam" || slices.ContainsFunc(items, func(r rawItem) bool { return r.Name == in.Name }) {
				continue
			}
			var v struct {
				ID int `json:"sceneItemId"`
			}
			if err := o.Request(ctx, "CreateSceneItem", map[string]any{"sceneName": scene, "sourceName": in.Name, "sceneItemEnabled": false}, &v); err != nil {
				return Added{}, err
			}
			return Added{ID: v.ID, Name: in.Name}, o.placeAndShow(ctx, scene, v.ID, at, cw, ch, true)
		}
	}

	settings := map[string]any{}
	switch n.Kind {
	case "text":
		settings = textSettings(kind, n.Text)
	case "image":
		settings["file"] = n.File
	case "web":
		settings = map[string]any{"url": n.URL, "width": int(cw), "height": int(ch)}
	case "chat":
		settings = o.chatSettings(n.Chat, at, cw, ch)
	case "challenge":
		w, h := pageSize(at, cw, ch)
		settings = map[string]any{"url": o.address(&servedPage{kind: "challenge", id: newID()}), "width": w, "height": h, "css": "", "reroute_audio": false}
	case "color":
		settings = map[string]any{"color": 0xFF0A0B0B, "width": int(cw), "height": int(ch)} // noir de Hune, en ABGR
	case "game":
		settings["capture_mode"] = "any_fullscreen"
	}
	a := Added{}
	for i := 1; ; i++ { // les noms sont uniques dans OBS : Écran, Écran 2, Écran 3…
		a.Name = numbered(i18n.T(baseNames[n.Kind]), i)
		var v struct {
			ID int `json:"sceneItemId"`
		}
		err := o.Request(ctx, "CreateInput", map[string]any{
			"sceneName": scene, "inputName": a.Name, "inputKind": kind, "inputSettings": settings, "sceneItemEnabled": false,
		}, &v)
		if isTaken(err) && i < 100 {
			continue
		}
		if err != nil {
			return Added{}, err
		}
		a.ID = v.ID
		break
	}

	show := true
	if n.Kind == "screen" || n.Kind == "window" || n.Kind == "webcam" {
		d, err := o.Detail(ctx, a.Name)
		if err == nil && len(d.Choices) == 0 {
			err = errNoChoice
		}
		if err != nil {
			_ = o.Request(ctx, "RemoveSceneItem", map[string]any{"sceneName": scene, "sceneItemId": a.ID}, nil)
			if errors.Is(err, errNoChoice) {
				err = map[string]error{
					"screen": errors.New("aucun écran trouvé par OBS"),
					"window": errors.New("aucune fenêtre ouverte à montrer"),
					"webcam": errNoWebcam,
				}[n.Kind]
			}
			return Added{}, err
		}
		if n.Kind != "window" && (n.Auto || len(d.Choices) == 1) {
			pick := d.Choices[0]
			for _, c := range d.Choices {
				if c.Screen != nil && c.Screen.X == 0 && c.Screen.Y == 0 {
					pick = c
				}
			}
			if err := o.Choose(ctx, a.Name, pick.Value); err != nil {
				return a, err
			}
		} else {
			a.NeedsChoice, show = true, false
		}
	}
	return a, o.placeAndShow(ctx, scene, a.ID, at, cw, ch, show)
}

func (o *OBS) placeAndShow(ctx context.Context, scene string, id int, at Rect, cw, ch float64, show bool) error {
	ref := map[string]any{"sceneName": scene, "sceneItemId": id, "sceneItemTransform": at.place(cw, ch)}
	if err := o.Request(ctx, "SetSceneItemTransform", ref, nil); err != nil || !show {
		return err
	}
	return o.Request(ctx, "SetSceneItemEnabled", map[string]any{"sceneName": scene, "sceneItemId": id, "sceneItemEnabled": true}, nil)
}

func textSettings(kind, text string) map[string]any {
	face := "Segoe UI"
	if !strings.HasPrefix(kind, "text_gdiplus") {
		face = "Sans Serif"
	}
	return map[string]any{"text": text, "align": "center", "font": map[string]any{"face": face, "style": "Bold", "size": 160, "flags": 1}}
}

// colorProps : réglages qui portent la couleur d'un texte (le texte de Linux et macOS en a deux, haut et bas).
func colorProps(obsKind string) []string {
	if baseKind(obsKind) == "text_ft2_source" {
		return []string{"color1", "color2"}
	}
	return []string{"color"}
}

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// OBS range les couleurs à l'envers (bleu, vert, rouge), avec l'opacité devant.
func obsColor(hex string) (uint32, bool) {
	if !colorRe.MatchString(hex) {
		return 0, false
	}
	n, _ := strconv.ParseUint(hex[1:], 16, 32)
	return 0xFF000000 | uint32(n&0xFF)<<16 | uint32(n&0xFF00) | uint32(n>>16), true
}

func readColor(v any) string {
	f, ok := v.(float64)
	if !ok {
		return "#ffffff" // réglage jamais touché : blanc
	}
	n := uint32(int64(f))
	return fmt.Sprintf("#%02x%02x%02x", n&0xFF, n>>8&0xFF, n>>16&0xFF)
}

func (o *OBS) setTextColor(ctx context.Context, source, obsKind, hex string) error {
	c, ok := obsColor(hex)
	if !ok {
		return errors.New("couleur invalide")
	}
	settings := map[string]any{}
	for _, p := range colorProps(obsKind) {
		settings[p] = c
	}
	return o.set(ctx, source, settings)
}

func numbered(name string, i int) string {
	if i < 2 {
		return name
	}
	return name + " " + strconv.Itoa(i)
}

// ── Scènes toutes faites ──

type template struct {
	name  string
	items []NewItem // du fond vers le premier plan
}

var templates = map[string]template{
	"empty":  {"Nouvelle scène", nil},
	"game":   {"En jeu", []NewItem{{Kind: "game"}, {Kind: "webcam", At: &corner}}},
	"stream": {"Jeu et chat", []NewItem{{Kind: "game"}, {Kind: "webcam", At: &corner}, {Kind: "chat"}}},
	"screen": {"Mon écran", []NewItem{{Kind: "screen"}, {Kind: "webcam", At: &corner}}},
	"chat":   {"Discussion", []NewItem{{Kind: "webcam", At: &full}}},
	"soon":   {"Ça commence", []NewItem{{Kind: "color"}, {Kind: "text", Text: "Ça commence bientôt"}}},
	"pause":  {"Pause", []NewItem{{Kind: "color"}, {Kind: "text", Text: "Je reviens tout de suite"}}},
	"end":    {"Fin", []NewItem{{Kind: "color"}, {Kind: "text", Text: "Merci d’être passés !"}}},
}

var starterPack = []string{"soon", "game", "chat", "pause", "end"}

// CreateScene crée une scène toute faite. Elle n'est pas montrée aux spectateurs.
// Ce qui manque (pas de webcam…) est signalé sans bloquer le reste.
func (o *OBS) CreateScene(ctx context.Context, tpl, name string) (created string, warnings []string, err error) {
	t, ok := templates[tpl]
	if !ok {
		return "", nil, errors.New("modèle de scène inconnu")
	}
	if name = strings.TrimSpace(name); name == "" {
		name = i18n.T(t.name)
	}
	kinds, err := o.kinds(ctx)
	if err != nil {
		return "", nil, err
	}
	for i := 1; ; i++ {
		created = numbered(name, i)
		err := o.Request(ctx, "CreateScene", map[string]any{"sceneName": created}, nil)
		if isTaken(err) && i < 100 {
			continue
		}
		if err != nil {
			return "", nil, err
		}
		break
	}
	for _, it := range t.items {
		it.Auto, it.Text = true, i18n.T(it.Text)
		if it.Kind == "game" && kinds["game"] == "" { // hors Windows, OBS n'a pas de capture de jeu
			it.Kind = "screen"
		}
		if _, err := o.Add(ctx, created, it); err != nil {
			warnings = append(warnings, fmt.Sprintf("%s : %v", created, err))
		}
	}
	return created, warnings, nil
}

// RemoveScene supprime une scène. Si elle est affichée, Hune passe d'abord à sa voisine ;
// pendant un live, c'est refusé : les spectateurs ne doivent pas voir une scène non choisie.
func (o *OBS) RemoveScene(ctx context.Context, scene string) error {
	names, current, err := o.sceneNames(ctx)
	if err != nil {
		return err
	}
	i := slices.Index(names, scene)
	if i < 0 {
		return errors.New("cette scène n’existe plus dans OBS")
	}
	if len(names) < 2 {
		return errors.New("OBS garde toujours au moins une scène")
	}
	if scene == current {
		var stream struct {
			Active bool `json:"outputActive"`
		}
		if err := o.Request(ctx, "GetStreamStatus", nil, &stream); err != nil {
			return err
		}
		if stream.Active {
			return errors.New("tes spectateurs voient cette scène : montres-en une autre, puis supprime-la")
		}
		next := i + 1
		if next == len(names) {
			next = i - 1
		}
		if err := o.Request(ctx, "SetCurrentProgramScene", map[string]any{"sceneName": names[next]}, nil); err != nil {
			return err
		}
	}
	return o.Request(ctx, "RemoveScene", map[string]any{"sceneName": scene}, nil)
}

// ItemChange : ce qui change sur un élément (nil = inchangé).
type ItemChange struct {
	Visible *bool         `json:"visible"`
	Rect    *Rect         `json:"rect"`
	Crop    *Crop         `json:"crop"`    // avec Rect
	Stretch *bool         `json:"stretch"` // avec Rect
	Move    int           `json:"move"`    // +1 : vers l'avant, -1 : vers le fond
	Choice  any           `json:"choice"`
	Text    *string       `json:"text"`
	Color   *string       `json:"color"` // #rrggbb
	URL     *string       `json:"url"`
	Chat    *ChatLook     `json:"chat"`
	Decor   *Decor        `json:"decor"`
	Behind  *BehindChange `json:"behind"` // la photo derrière une webcam
}

func (o *OBS) Change(ctx context.Context, scene string, id int, c ItemChange) error {
	items, err := o.sceneItems(ctx, scene)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(items, func(r rawItem) bool { return r.ID == id })
	if i < 0 {
		return errors.New("cet élément n’est plus dans la scène")
	}
	source, kind := items[i].Name, items[i].kind()
	ref := func(more map[string]any) map[string]any {
		more["sceneName"], more["sceneItemId"] = scene, id
		return more
	}
	if c.Choice != nil {
		if err := o.Choose(ctx, source, c.Choice); err != nil {
			return err
		}
	}
	if c.Text != nil {
		if kind != "text" || len([]rune(*c.Text)) > 500 {
			return errors.New("texte invalide")
		}
		if err := o.set(ctx, source, map[string]any{"text": *c.Text}); err != nil {
			return err
		}
	}
	if c.Color != nil {
		if kind != "text" {
			return errors.New("seul un texte a une couleur")
		}
		if err := o.setTextColor(ctx, source, items[i].InputKind, *c.Color); err != nil {
			return err
		}
	}
	var page *servedPage // une page de Hune : chat ou défi
	if kind == "web" && (c.Rect != nil || c.Chat != nil || c.URL != nil || c.Decor != nil) {
		page = o.servedPage(ctx, source)
	}
	if c.Chat != nil {
		if page == nil || page.kind != "chat" {
			return errors.New("cet élément n’est pas un chat")
		}
		if err := o.setChatLook(ctx, source, page.chat, *c.Chat); err != nil {
			return err
		}
	}
	if c.Decor != nil && (page != nil || !canDecorate(kind)) {
		return errors.New("cet élément n’a pas de contour à régler")
	}
	if c.URL != nil {
		if kind != "web" || page != nil || !validPage(*c.URL) {
			return errors.New("adresse invalide : elle doit commencer par https://")
		}
		if err := o.set(ctx, source, map[string]any{"url": *c.URL}); err != nil {
			return err
		}
	}
	if c.Rect != nil {
		if !c.Rect.valid() || c.Crop != nil && !c.Crop.valid() {
			return errors.New("place invalide")
		}
		cw, ch, err := o.canvas(ctx)
		if err != nil {
			return err
		}
		to := items[i].Transform.place(*c.Rect, c.Crop, c.Stretch, cw, ch)
		if page != nil { // la page prend la taille du cadre : le texte se remet en lignes, rien n'est déformé
			w, h := pageSize(*c.Rect, cw, ch)
			if err := o.set(ctx, source, map[string]any{"width": w, "height": h}); err != nil {
				return err
			}
			to["boundsType"], to["cropLeft"], to["cropRight"], to["cropTop"], to["cropBottom"] = "OBS_BOUNDS_SCALE_INNER", 0, 0, 0, 0
		}
		if err := o.Request(ctx, "SetSceneItemTransform", ref(map[string]any{"sceneItemTransform": to}), nil); err != nil {
			return err
		}
	}
	if canDecorate(kind) && page == nil && (c.Decor != nil || c.Rect != nil) {
		if err := o.redecorate(ctx, scene, id, source, c.Decor); err != nil {
			return err
		}
	}
	if c.Behind != nil {
		if kind != "webcam" {
			return errors.New("seule une webcam a un fond à changer")
		}
		if err := o.setBehind(ctx, scene, items[i], *c.Behind); err != nil {
			return err
		}
	}
	var photos map[string]*behindKept
	if c.Move != 0 || canDecorate(kind) && page == nil {
		inputs, err := o.inputs(ctx)
		if err != nil {
			return err
		}
		photos = o.behinds(ctx, inputs)
	}
	if c.Move != 0 {
		if to := neighbour(items, i, c.Move, photos); to != i {
			if err := o.Request(ctx, "SetSceneItemIndex", ref(map[string]any{"sceneItemIndex": to}), nil); err != nil {
				return err
			}
		}
	}
	if c.Visible != nil { // en dernier : on montre l'élément une fois réglé
		if err := o.Request(ctx, "SetSceneItemEnabled", ref(map[string]any{"sceneItemEnabled": *c.Visible}), nil); err != nil {
			return err
		}
	}
	if k := photos[source]; k != nil && c.Behind == nil {
		if c.Rect != nil || c.Decor != nil { // autre forme ou autre habillage : la photo est redessinée
			if items, err = o.sceneItems(ctx, scene); err != nil {
				return err
			}
			if i := slices.IndexFunc(items, func(r rawItem) bool { return r.ID == id }); i >= 0 {
				if err := o.drawBehind(ctx, scene, items[i], k); err != nil {
					return err
				}
			}
		}
		return o.followBehind(ctx, scene, k)
	}
	return nil
}

func decodeSettings(b []byte) (map[string]any, error) {
	d := json.NewDecoder(strings.NewReader(string(b)))
	d.UseNumber() // garde les nombres tels quels
	var m map[string]any
	err := d.Decode(&m)
	return m, err
}
