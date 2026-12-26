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
}

var defaultChat = ChatLook{Background: "#0b0b0a", Opacity: 60, Size: 28}

func (l ChatLook) valid() bool {
	return (l.Background == "" || colorRe.MatchString(l.Background)) && l.Opacity >= 0 && l.Opacity <= 100 && l.Size >= 8 && l.Size <= 200 && l.Fade >= 0 && l.Fade <= 3600
}

func (l ChatLook) url(page string) string {
	q := url.Values{"id": {l.ID}, "op": {strconv.Itoa(l.Opacity)}, "size": {strconv.Itoa(l.Size)}, "fade": {strconv.Itoa(l.Fade)}}
	if l.Background != "" {
		q.Set("bg", l.Background[1:])
	}
	if l.Commands {
		q.Set("cmd", "1")
	}
	return page + "&" + q.Encode()
}

// readChat reconnaît une page de chat de Hune, même si son port ou sa clé ont changé depuis.
func readChat(address string) (ChatLook, bool) {
	u, err := url.Parse(address)
	if err != nil || u.Path != "/chat-obs" || u.Hostname() != "localhost" && !net.ParseIP(u.Hostname()).IsLoopback() {
		return ChatLook{}, false
	}
	q := u.Query()
	n := func(k string, def int) int {
		if v, err := strconv.Atoi(q.Get(k)); err == nil {
			return v
		}
		return def
	}
	l := ChatLook{ID: q.Get("id"), Opacity: n("op", defaultChat.Opacity), Size: n("size", defaultChat.Size), Fade: n("fade", 0), Commands: q.Get("cmd") == "1"}
	if bg := q.Get("bg"); bg != "" {
		l.Background = "#" + bg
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

// canChat : l'adresse 127.0.0.1 n'a de sens que pour un OBS ouvert sur ce PC.
func (o *OBS) canChat() bool {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.chatPage != "" && onThisPC(o.addr)
}

func pageSize(r Rect, cw, ch float64) (w, h int) {
	return max(16, int(math.Round(r.W*cw))), max(16, int(math.Round(r.H*ch)))
}

func (o *OBS) chatSettings(l ChatLook, at Rect, cw, ch float64) map[string]any {
	if l.Size == 0 { // rien de choisi : la même place à l'écran en 720p, 1080p ou 1440p
		l = defaultChat
		l.Size = max(12, int(math.Round(float64(l.Size)*ch/1080)))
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

func (o *OBS) chatLook(ctx context.Context, source string) (ChatLook, bool) {
	address, err := o.pageURL(ctx, source)
	if err != nil {
		return ChatLook{}, false
	}
	return readChat(address)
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

// chats trouve les chats posés par Hune, par nom de source, et corrige leur adresse si Hune a
// changé de port ou de clé (version d'essai, réinstallation).
func (o *OBS) chats(ctx context.Context, inputs []obsInput) map[string]ChatLook {
	out := map[string]ChatLook{}
	if !o.canChat() {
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
		l, ok := readChat(address)
		if !ok {
			continue
		}
		if !strings.HasPrefix(address, o.chatPage+"&") || l.ID == "" {
			if l.ID == "" {
				l.ID = newID()
			}
			if o.set(ctx, in.Name, map[string]any{"url": l.url(o.chatPage)}) != nil {
				continue
			}
		}
		out[in.Name] = l
	}
	return out
}

// keepChats recharge les chats restés vides. OBS n'ouvre ses pages qu'une fois : s'il a démarré
// avant Hune, elles ont échoué, et les viewers ne verraient jamais le chat.
func (m *Module) keepChats(ctx context.Context) {
	m.mu.Lock()
	ready := m.obsStats != nil && time.Since(m.chatsAt) > 30*time.Second
	if m.obsStats == nil {
		m.chatsAt = time.Time{} // OBS fermé : vérifier dès qu'il revient
	}
	if ready {
		m.chatsAt = time.Now()
	}
	m.mu.Unlock()
	if !ready || m.deps.ChatOpen == nil || !m.obs.canChat() {
		return
	}
	inputs, err := m.obs.inputs(ctx)
	if err != nil {
		return
	}
	for name, l := range m.obs.chats(ctx, inputs) {
		if !m.deps.ChatOpen(l.ID) {
			_ = m.obs.Request(ctx, "PressInputPropertiesButton", map[string]any{"inputName": name, "propertyName": "refreshnocache"}, nil)
		}
	}
}
