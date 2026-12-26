package twitch

// Le chat de la chaîne, lu en direct. Twitch le diffuse avec le protocole IRC
// (https://dev.twitch.tv/docs/chat/irc/) : des lignes de texte dans une liaison WebSocket.
// On s'y connecte en anonyme (pseudo « justinfan… »), donc sans jeton ni compte : Hune
// peut lire, jamais écrire. La liaison reste ouverte même si aucune page n'affiche le
// chat, pour que d'autres modules puissent le suivre (Module.OnMessage).
//
// Rien n'est enregistré sur le disque : seuls les derniers messages restent en mémoire.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math/rand/v2"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

const (
	chatURL     = "wss://irc-ws.chat.twitch.tv:443"
	chatKeep    = 150              // messages gardés en mémoire
	chatHold    = 25 * time.Second // attente maximale d'une page qui guette un nouveau message
	chatPing    = time.Minute
	chatSilence = 150 * time.Second // sans aucune ligne reçue, la liaison est considérée comme morte
)

// ChatPart : un bout de message, du texte ou une emote.
type ChatPart struct {
	Text  string `json:"text"`
	Emote string `json:"emote,omitempty"` // identifiant de l'image chez Twitch
}

// ChatMessage : un message du chat, ou une annonce de Twitch (abonnement, raid…).
type ChatMessage struct {
	ID     string     `json:"id"`
	Time   time.Time  `json:"time"`
	Login  string     `json:"login"`
	Name   string     `json:"name"`
	Color  string     `json:"color"`  // couleur du pseudo (#rrggbb), vide si l'auteur n'en a pas
	Badges []string   `json:"badges"` // broadcaster, moderator, vip, subscriber
	Parts  []ChatPart `json:"parts"`
	Notice string     `json:"notice"` // « s'abonne », « arrive en raid »… ; vide pour un message
	Action bool       `json:"action"` // écrit avec /me
	Bits   int        `json:"bits"`

	Text      string `json:"-"` // le message entier
	EmoteOnly bool   `json:"-"` // que des emotes
}

// ChatView : ce que renvoie GET /api/twitch/chat.
type ChatView struct {
	Version   int64         `json:"version"` // change à chaque nouveauté ; à renvoyer dans ?v=
	Channel   string        `json:"channel"`
	Connected bool          `json:"connected"`
	Messages  []ChatMessage `json:"messages"`
}

type chat struct {
	url string // remplaçable dans les tests

	mu      sync.Mutex
	view    ChatView
	changed chan struct{}      // fermé puis remplacé à chaque nouveauté
	cut     context.CancelFunc // coupe la liaison en cours
	done    <-chan struct{}    // arrêt de Hune

	sampleUntil time.Time // messages d'exemple dans OBS jusque-là (overlay.go)
}

func newChat() *chat {
	// Partir de l'heure : après une relance de Hune, une page ouverte ne confond pas les numéros.
	return &chat{url: chatURL, view: ChatView{Version: time.Now().UnixMilli(), Messages: []ChatMessage{}}, changed: make(chan struct{})}
}

// update modifie l'état et réveille les pages qui attendent. Les messages sont toujours
// recopiés, jamais modifiés sur place : une page peut être en train de les lire.
func (c *chat) update(f func(v *ChatView)) {
	c.mu.Lock()
	defer c.mu.Unlock()
	f(&c.view)
	c.view.Version++
	close(c.changed)
	c.changed = make(chan struct{})
}

// setChannel change de chaîne : on oublie l'ancien chat et on se reconnecte.
func (c *chat) setChannel(channel string) {
	c.mu.Lock()
	same := c.view.Channel == channel
	c.mu.Unlock()
	if same {
		return
	}
	c.update(func(v *ChatView) { v.Channel, v.Connected, v.Messages = channel, false, []ChatMessage{} })
	c.mu.Lock()
	cut := c.cut
	c.mu.Unlock()
	if cut != nil {
		cut()
	}
}

// wait rend l'état du chat, en attendant une nouveauté si la page a déjà la version `seen`.
func (c *chat) wait(ctx context.Context, seen int64) ChatView {
	c.mu.Lock()
	v, changed, done := c.view, c.changed, c.done
	c.mu.Unlock()
	if v.Version != seen {
		return v
	}
	t := time.NewTimer(chatHold)
	defer t.Stop()
	select {
	case <-changed:
	case <-t.C:
	case <-ctx.Done():
	case <-done:
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.view
}

// stopped est fermé quand Hune s'arrête (nil, donc jamais, avant run).
func (c *chat) stopped() <-chan struct{} {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.done
}

// run garde la liaison ouverte et la refait au besoin, de moins en moins vite.
func (c *chat) run(ctx context.Context, onMessage func(ChatMessage)) {
	c.mu.Lock()
	c.done = ctx.Done()
	c.mu.Unlock()
	pause := time.Second
	for ctx.Err() == nil {
		link, cut := context.WithCancel(ctx)
		c.mu.Lock()
		c.cut = cut
		channel, changed := c.view.Channel, c.changed
		c.mu.Unlock()
		if channel == "" { // pas encore de chaîne réglée
			cut()
			select {
			case <-ctx.Done():
			case <-changed:
			}
			continue
		}
		started := time.Now()
		err := c.follow(link, channel, onMessage)
		moved := link.Err() != nil // chaîne changée ou arrêt : pas une panne
		cut()
		c.mu.Lock()
		was := c.view.Connected
		c.mu.Unlock()
		if was {
			c.update(func(v *ChatView) { v.Connected = false })
		}
		if moved {
			pause = time.Second
			continue
		}
		if time.Since(started) > time.Minute {
			pause = time.Second
		}
		if pause == time.Second { // une ligne par panne, pas une par essai
			log.Printf("chat Twitch : %v", err)
		}
		c.mu.Lock()
		now, changed := c.view.Channel, c.changed
		c.mu.Unlock()
		if now != channel {
			continue
		}
		select {
		case <-ctx.Done():
		case <-changed: // hors liaison, seule la chaîne peut changer
		case <-time.After(pause):
		}
		pause = min(2*pause, time.Minute)
	}
}

// follow se connecte et lit le chat jusqu'à la coupure.
func (c *chat) follow(ctx context.Context, channel string, onMessage func(ChatMessage)) error {
	dial, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(dial, c.url, nil)
	if err != nil {
		return errors.New("Twitch injoignable (connexion Internet ?)")
	}
	defer conn.CloseNow()
	conn.SetReadLimit(1 << 20)
	say := func(line string) error {
		w, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		return conn.Write(w, websocket.MessageText, []byte(line+"\r\n"))
	}
	for _, line := range []string{"CAP REQ :twitch.tv/tags twitch.tv/commands", fmt.Sprintf("NICK justinfan%d", 10000+rand.IntN(80000)), "JOIN #" + strings.ToLower(channel)} {
		if err := say(line); err != nil {
			return err
		}
	}
	// Un « PING » régulier : sa réponse prouve que la liaison vit encore (PC sorti de veille…).
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		t := time.NewTicker(chatPing)
		defer t.Stop()
		for {
			select {
			case <-stop:
				return
			case <-t.C:
				if say("PING :hune") != nil {
					return
				}
			}
		}
	}()
	for {
		read, cancel := context.WithTimeout(ctx, chatSilence)
		_, b, err := conn.Read(read)
		cancel()
		if err != nil {
			return err
		}
		for _, raw := range strings.Split(string(b), "\r\n") {
			l := parseIRC(raw)
			switch l.command {
			case "PING":
				if err := say("PONG :" + l.text); err != nil {
					return err
				}
			case "RECONNECT":
				return errors.New("Twitch demande de se reconnecter")
			case "ROOMSTATE": // envoyé à l'entrée dans le chat, puis quand ses réglages changent
				c.mu.Lock()
				in := c.view.Connected
				c.mu.Unlock()
				if !in {
					c.update(func(v *ChatView) { v.Connected = true })
				}
			case "PRIVMSG", "USERNOTICE":
				m, ok := l.message()
				if !ok || ctx.Err() != nil {
					continue
				}
				c.update(func(v *ChatView) {
					old := v.Messages[max(0, len(v.Messages)-chatKeep+1):]
					v.Messages = append(append(make([]ChatMessage, 0, len(old)+1), old...), m)
				})
				if l.command == "PRIVMSG" && onMessage != nil {
					onMessage(m)
				}
			case "CLEARMSG": // un message supprimé par la modération
				c.remove(func(m ChatMessage) bool { return m.ID == l.tags["target-msg-id"] })
			case "CLEARCHAT": // une personne exclue, ou tout le chat vidé
				c.remove(func(m ChatMessage) bool { return l.text == "" || m.Login == l.text })
			}
		}
	}
}

func (c *chat) remove(gone func(ChatMessage) bool) {
	c.update(func(v *ChatView) {
		kept := make([]ChatMessage, 0, len(v.Messages))
		for _, m := range v.Messages {
			if !gone(m) {
				kept = append(kept, m)
			}
		}
		v.Messages = kept
	})
}

// ── Lecture d'une ligne : « @tags :auteur!… COMMANDE #chaîne :texte » ──

type ircLine struct {
	tags    map[string]string
	login   string
	command string
	text    string
}

var tagEscapes = strings.NewReplacer(`\:`, ";", `\s`, " ", `\\`, `\`, `\r`, "", `\n`, " ")

func parseIRC(s string) ircLine {
	l := ircLine{tags: map[string]string{}}
	if strings.HasPrefix(s, "@") {
		var tags string
		tags, s, _ = strings.Cut(s[1:], " ")
		for _, t := range strings.Split(tags, ";") {
			k, v, _ := strings.Cut(t, "=")
			l.tags[k] = tagEscapes.Replace(v)
		}
	}
	if strings.HasPrefix(s, ":") {
		var from string
		from, s, _ = strings.Cut(s[1:], " ")
		l.login, _, _ = strings.Cut(from, "!")
	}
	head, text, _ := strings.Cut(s, " :")
	if strings.HasPrefix(s, "PING :") {
		head = "PING"
	}
	l.command, _, _ = strings.Cut(head, " ")
	l.text = text
	return l
}

var colorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func (l ircLine) message() (ChatMessage, bool) {
	m := ChatMessage{ID: l.tags["id"], Time: time.Now().UTC(), Login: l.login, Name: l.tags["display-name"], Badges: []string{}, Text: l.text}
	if ms, err := strconv.ParseInt(l.tags["tmi-sent-ts"], 10, 64); err == nil {
		m.Time = time.UnixMilli(ms).UTC()
	}
	if l.command == "USERNOTICE" {
		m.Login = l.tags["login"]
		if m.Notice = l.notice(); m.Notice == "" {
			return m, false
		}
	}
	if m.Name == "" {
		m.Name = m.Login
	}
	if c := l.tags["color"]; colorRe.MatchString(c) {
		m.Color = c
	}
	for _, b := range strings.Split(l.tags["badges"], ",") {
		switch name, _, _ := strings.Cut(b, "/"); name {
		case "broadcaster", "vip", "subscriber":
			m.Badges = append(m.Badges, name)
		case "moderator", "lead_moderator":
			m.Badges = append(m.Badges, "moderator")
		case "founder": // les tout premiers abonnés
			m.Badges = append(m.Badges, "subscriber")
		}
	}
	m.Bits, _ = strconv.Atoi(l.tags["bits"])
	if t, ok := strings.CutPrefix(m.Text, "\x01ACTION "); ok {
		m.Text, m.Action = strings.TrimSuffix(t, "\x01"), true
	}
	m.Parts, m.EmoteOnly = splitEmotes(m.Text, l.tags["emotes"])
	return m, m.ID != ""
}

// notice dit en français ce que Twitch annonce. Vide : annonce à ne pas montrer.
func (l ircLine) notice() string {
	n := func(tag string) int { v, _ := strconv.Atoi(l.tags["msg-param-"+tag]); return v }
	switch l.tags["msg-id"] {
	case "sub":
		return "s’abonne"
	case "resub":
		if months := n("cumulative-months"); months > 1 {
			return fmt.Sprintf("se réabonne (%d mois)", months)
		}
		return "se réabonne"
	case "subgift":
		if l.tags["msg-param-community-gift-id"] != "" {
			return "" // déjà compté dans « offre N abonnements »
		}
		return "offre un abonnement à " + l.tags["msg-param-recipient-display-name"]
	case "submysterygift":
		if count := n("mass-gift-count"); count > 1 {
			return fmt.Sprintf("offre %d abonnements", count)
		}
		return "offre un abonnement"
	case "raid":
		if count := n("viewerCount"); count != 1 {
			return fmt.Sprintf("arrive en raid avec %d personnes", count)
		}
		return "arrive en raid avec 1 personne"
	case "announcement":
		return "fait une annonce"
	case "sharedchatnotice": // vient du chat d'une autre chaîne
		return ""
	}
	return l.tags["system-msg"]
}

var emoteIDRe = regexp.MustCompile(`^[a-zA-Z0-9_]+$`)

// splitEmotes découpe le texte avec les places données par Twitch, comptées en caractères :
// « 25:0-4,12-16/1902:6-10 » = l'emote 25 deux fois, puis la 1902.
func splitEmotes(text, places string) ([]ChatPart, bool) {
	type place struct {
		id       string
		from, to int
	}
	runes := []rune(text)
	var found []place
	for _, e := range strings.Split(places, "/") {
		id, ranges, ok := strings.Cut(e, ":")
		if !ok || !emoteIDRe.MatchString(id) {
			continue
		}
		for _, r := range strings.Split(ranges, ",") {
			a, b, _ := strings.Cut(r, "-")
			from, err1 := strconv.Atoi(a)
			to, err2 := strconv.Atoi(b)
			if err1 == nil && err2 == nil && from >= 0 && from <= to && to < len(runes) {
				found = append(found, place{id, from, to + 1})
			}
		}
	}
	sort.Slice(found, func(i, j int) bool { return found[i].from < found[j].from })
	parts, at, only := []ChatPart{}, 0, len(found) > 0
	plain := func(to int) {
		if to > at {
			t := string(runes[at:to])
			parts = append(parts, ChatPart{Text: t})
			only = only && strings.TrimSpace(t) == ""
		}
	}
	for _, p := range found {
		if p.from < at { // places qui se chevauchent : on garde la première
			continue
		}
		plain(p.from)
		parts = append(parts, ChatPart{Text: string(runes[p.from:p.to]), Emote: p.id})
		at = p.to
	}
	plain(len(runes))
	return parts, only
}

func (m *Module) chatRoutes(add func(string, http.HandlerFunc)) {
	// La réponse attend le prochain message (25 s au plus) : le chat arrive aussitôt,
	// sans que la page ait à redemander chaque seconde.
	add("GET /api/twitch/chat", func(w http.ResponseWriter, r *http.Request) {
		seen, _ := strconv.ParseInt(r.URL.Query().Get("v"), 10, 64)
		httpx.JSON(w, m.chat.wait(r.Context(), seen))
	})
}
