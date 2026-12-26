package live

// Le chat Twitch dans une scène, vu par les viewers. Pour OBS c'est une « source navigateur » :
// une page transparente servie par Hune (twitch/overlay.go). Son apparence est écrite dans son
// adresse : chaque scène peut avoir un chat différent, et OBS garde tout avec ses scènes.

import (
	"context"
	"errors"
	"math"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type ChatLook struct {
	ID         string `json:"id"`         // choisi par Hune, pour savoir quelles pages sont ouvertes
	Background string `json:"background"` // #rrggbb, vide = transparent
	Opacity    int    `json:"opacity"`    // du fond, 0 à 100
	Size       int    `json:"size"`       // hauteur du texte, en pixels de l'image du live
	Fade       int    `json:"fade"`       // un message s'efface après tant de secondes, 0 = jamais
	Commands   bool   `json:"commands"`   // montrer aussi les commandes de bot (« !discord »)
	Bubbles    bool   `json:"bubbles"`    // une bulle par message, au lieu d'un seul cadre
	Names      string `json:"names"`      // étiquette derrière le pseudo (bulles), #rrggbb, vide = sans
	Border     int    `json:"border"`     // contour du cadre ou des bulles, en % de la taille du texte
	Color      string `json:"color"`      // du contour, #rrggbb
	Radius     int    `json:"radius"`     // coins arrondis, en % de la taille du texte
	Top        bool   `json:"top"`        // les anciens messages s'effacent en fondu vers le haut
}

var defaultChat = ChatLook{Background: "#0b0b0a", Opacity: 60, Size: 28, Color: "#ffffff", Radius: 50}

func (l ChatLook) valid() bool {
	return (l.Background == "" || colorRe.MatchString(l.Background)) && l.Opacity >= 0 && l.Opacity <= 100 && l.Size >= 8 && l.Size <= 200 && l.Fade >= 0 && l.Fade <= 3600 &&
		(l.Names == "" || colorRe.MatchString(l.Names)) && l.Border >= 0 && l.Border <= 50 && colorRe.MatchString(l.Color) && l.Radius >= 0 && l.Radius <= 150
}

func (l ChatLook) url(page string) string {
	q := url.Values{"id": {l.ID}, "op": {strconv.Itoa(l.Opacity)}, "size": {strconv.Itoa(l.Size)}, "fade": {strconv.Itoa(l.Fade)}}
	if l.Background != "" {
		q.Set("bg", l.Background[1:])
	}
	if l.Commands {
		q.Set("cmd", "1")
	}
	if l.Bubbles {
		q.Set("bub", "1")
	}
	if l.Names != "" {
		q.Set("names", l.Names[1:])
	}
	if l.Top {
		q.Set("top", "1")
	}
	q.Set("bw", strconv.Itoa(l.Border))
	q.Set("bc", l.Color[1:])
	q.Set("rad", strconv.Itoa(l.Radius))
	return page + "&" + q.Encode()
}

func ownPage(address, path string) (url.Values, bool) {
	u, err := url.Parse(address)
	if err != nil || u.Path != path || u.Hostname() != "localhost" && !net.ParseIP(u.Hostname()).IsLoopback() {
		return nil, false
	}
	return u.Query(), true
}

// readChat reconnaît une page de chat de Hune, même si son port ou sa clé ont changé depuis.
func readChat(address string) (ChatLook, bool) {
	q, ok := ownPage(address, "/chat-obs")
	if !ok {
		return ChatLook{}, false
	}
	n := func(k string, def int) int {
		if v, err := strconv.Atoi(q.Get(k)); err == nil {
			return v
		}
		return def
	}
	l := ChatLook{ID: q.Get("id"), Opacity: n("op", defaultChat.Opacity), Size: n("size", defaultChat.Size), Fade: n("fade", 0), Commands: q.Get("cmd") == "1",
		Bubbles: q.Get("bub") == "1", Top: q.Get("top") == "1", Border: n("bw", 0), Radius: n("rad", defaultChat.Radius), Color: defaultChat.Color}
	for to, k := range map[*string]string{&l.Background: "bg", &l.Names: "names", &l.Color: "bc"} {
		if v := q.Get(k); v != "" {
			*to = "#" + v
		}
	}
	if !l.valid() {
		id := l.ID
		l = defaultChat
		l.ID = id
	}
	return l, true
}

// ServeChat donne l'adresse de la page de chat, clé comprise. À appeler avant Run.
func (m *Module) ServeChat(page string) { m.obs.chatPage = page }

// ServeChallenge : de même pour la page du défi (package challenge).
func (m *Module) ServeChallenge(page string) { m.obs.challengePage = page }

func (o *OBS) here() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return onThisPC(o.addr)
}

// canServe : l'adresse 127.0.0.1 n'a de sens que pour un OBS ouvert sur ce PC.
func (o *OBS) canServe(kind string) bool {
	return o.here() && (kind == "chat" && o.chatPage != "" || kind == "challenge" && o.challengePage != "")
}

func pageSize(r Rect, cw, ch float64) (w, h int) {
	return max(16, int(math.Round(r.W*cw))), max(16, int(math.Round(r.H*ch)))
}

func (o *OBS) chatSettings(l ChatLook, at Rect, cw, ch float64) map[string]any {
	if l.Size == 0 { // rien de choisi : la même place à l'écran en 720p, 1080p ou 1440p
		l = defaultChat
		l.Size = max(12, int(math.Round(float64(l.Size)*ch/1080)))
	}
	if l.Color == "" { // demandé par une ancienne page
		l.Color = defaultChat.Color
	}
	l.ID = newID()
	w, h := pageSize(at, cw, ch)
	// css vide : OBS ajoute sinon son propre style aux pages.
	return map[string]any{"url": l.url(o.chatPage), "width": w, "height": h, "css": "", "reroute_audio": false}
}

func (o *OBS) pageURL(ctx context.Context, source string) (string, error) {
	var s struct {
		Settings struct {
			URL string `json:"url"`
		} `json:"inputSettings"`
	}
	err := o.Request(ctx, "GetInputSettings", map[string]any{"inputName": source}, &s)
	return s.Settings.URL, err
}

// servedPage : ce qu'est une page web pour Hune, chat ou défi. nil : une page ordinaire.
type servedPage struct {
	kind string // chat ou challenge
	id   string
	chat ChatLook
}

func (o *OBS) readPage(address string) *servedPage {
	if l, ok := readChat(address); ok {
		return &servedPage{kind: "chat", id: l.ID, chat: l}
	}
	if q, ok := ownPage(address, "/challenge-obs"); ok {
		return &servedPage{kind: "challenge", id: q.Get("id")}
	}
	return nil
}

func (o *OBS) address(p *servedPage) string {
	if p.kind == "chat" {
		p.chat.ID = p.id
		return p.chat.url(o.chatPage)
	}
	return o.challengePage + "&id=" + url.QueryEscape(p.id)
}

func (o *OBS) servedPage(ctx context.Context, source string) *servedPage {
	address, err := o.pageURL(ctx, source)
	if err != nil {
		return nil
	}
	return o.readPage(address)
}

func (o *OBS) setChatLook(ctx context.Context, source string, old, l ChatLook) error {
	l.ID = old.ID
	if !l.valid() {
		return errors.New("réglage du chat invalide")
	}
	if l == old { // la même adresse rechargerait la page pour rien
		return nil
	}
	return o.set(ctx, source, map[string]any{"url": l.url(o.chatPage)})
}

// pages trouve les pages posées par Hune, par nom de source, et corrige leur adresse si Hune a
// changé de port ou de clé (version d'essai, réinstallation).
func (o *OBS) pages(ctx context.Context, inputs []obsInput) map[string]*servedPage {
	out := map[string]*servedPage{}
	if !o.here() {
		return out
	}
	for _, in := range inputs {
		if findKind(in.Kind).kind != "web" {
			continue
		}
		address, err := o.pageURL(ctx, in.Name)
		if err != nil {
			continue
		}
		p := o.readPage(address)
		if p == nil || !o.canServe(p.kind) {
			continue
		}
		base := map[string]string{"chat": o.chatPage, "challenge": o.challengePage}[p.kind]
		if !strings.HasPrefix(address, base+"&") || p.id == "" {
			if p.id == "" {
				p.id = newID()
			}
			if o.set(ctx, in.Name, map[string]any{"url": o.address(p)}) != nil {
				continue
			}
		}
		p.chat.ID = p.id
		out[in.Name] = p
	}
	return out
}

// keepPages recharge les pages restées vides. OBS n'ouvre ses pages qu'une fois : s'il a démarré
// avant Hune, elles ont échoué, et les viewers ne verraient jamais le chat ni le défi.
func (m *Module) keepPages(ctx context.Context) {
	m.mu.Lock()
	ready := m.obsStats != nil && time.Since(m.pagesAt) > 30*time.Second
	if m.obsStats == nil {
		m.pagesAt = time.Time{} // OBS fermé : vérifier dès qu'il revient
	}
	if ready {
		m.pagesAt = time.Now()
	}
	m.mu.Unlock()
	if !ready || m.deps.PageOpen == nil || !m.obs.here() {
		return
	}
	inputs, err := m.obs.inputs(ctx)
	if err != nil {
		return
	}
	for name, p := range m.obs.pages(ctx, inputs) {
		if !m.deps.PageOpen(p.id) {
			_ = m.obs.Request(ctx, "PressInputPropertiesButton", map[string]any{"inputName": name, "propertyName": "refreshnocache"}, nil)
		}
	}
}
