package alerts

// Notifications sur le téléphone, sans Discord ni compte, avec ntfy (https://ntfy.sh).
//
// ntfy est une appli gratuite (Android et iPhone) qui s'abonne à un « sujet ». Quiconque
// connaît le nom du sujet peut lire et écrire dedans : ce nom vaut donc un mot de passe.
// Hune en tire un au hasard, et le montre seulement pour relier un téléphone.
// Les messages passent par le serveur de ntfy : on n'y met ni compte ni adresse IP.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/security"
)

const ntfyServer = "https://ntfy.sh"

// Types de notifications du téléphone, chacun avec son interrupteur.
const (
	KindSecurity = "security" // alertes de Security et Network
	KindLive     = "live"     // le live Twitch démarre
	KindUpload   = "upload"   // vidéo envoyée sur YouTube ou TikTok, ou envoi raté
	KindChat     = "chat"     // messages du chat Twitch (chatdigest.go)
)

// defaultKinds : le chat est coupé tant qu'on ne le demande pas, car des pseudos et des
// messages écrits par d'autres personnes passeraient par ntfy.
var defaultKinds = map[string]bool{KindSecurity: true, KindLive: true, KindUpload: true, KindChat: false}

func (s Settings) kinds() map[string]bool {
	out := maps.Clone(defaultKinds)
	for k, on := range s.PhoneKinds {
		if _, known := defaultKinds[k]; known {
			out[k] = on
		}
	}
	return out
}

var ErrPhoneOff = errors.New("aucun téléphone relié")

// PhoneLink : de quoi relier un téléphone (GET /api/settings/alerts/phone).
type PhoneLink struct {
	Topic string `json:"topic"`
}

// newTopic : 80 bits au hasard, écrits en 16 signes faciles à recopier sur un iPhone
// (ni i, l, o, u, qu'on confond), ex. hune-7k2m-x9qd-4hbt-w3nz.
func newTopic() string {
	const signs = "0123456789abcdefghjkmnpqrstvwxyz" // 32 signes
	b := make([]byte, 16)
	_, _ = rand.Read(b) // ne renvoie jamais d'erreur depuis Go 1.24
	out := []byte("hune")
	for i, v := range b {
		if i%4 == 0 {
			out = append(out, '-')
		}
		out = append(out, signs[v%32])
	}
	return string(out)
}

// push : message au format JSON de ntfy (https://docs.ntfy.sh/publish/#publish-as-json).
type push struct {
	Topic    string   `json:"topic"`
	Title    string   `json:"title"`
	Message  string   `json:"message"`
	Tags     []string `json:"tags,omitempty"`  // noms d'emojis, affichés devant le titre
	Priority int      `json:"priority"`        // 3 = son et vibration, 4 = aussi un bandeau à l’écran
	Click    string   `json:"click,omitempty"` // page ouverte quand on touche la notification
	Delay    string   `json:"delay,omitempty"` // envoi différé par ntfy, 10 s au moins
}

// Message : une notification du téléphone envoyée par un autre module.
type Message struct {
	Title, Text, Link string
	Tag               string // nom d'emoji ntfy
}

// PhoneOn dit si ce type de notification doit partir.
func (n *Notifier) PhoneOn(kind string) bool {
	n.mu.Lock()
	defer n.mu.Unlock()
	return n.s.PhoneTopic != "" && n.s.kinds()[kind]
}

// SendPhone envoie une notification si ce type est activé, sinon ne fait rien.
// Attend la réponse de ntfy (10 s au plus) : à lancer dans une goroutine.
func (n *Notifier) SendPhone(ctx context.Context, kind string, m Message) {
	if !n.PhoneOn(kind) {
		return
	}
	n.record(&n.phone, n.sendPhone(ctx, push{Topic: n.topic(), Title: m.Title, Message: m.Text, Tags: []string{m.Tag}, Priority: 4, Click: m.Link}))
}

// buildPush réunit les événements d'un même relevé en une seule notification :
// ntfy limite le nombre de messages par jour, et dix alertes d'un coup ne se lisent pas.
// `events` vient de Pick : les plus graves d'abord.
func buildPush(topic, machine string, events []security.Event) push {
	p := push{Topic: topic, Title: i18n.T("À surveiller sur " + machine), Tags: []string{"warning"}, Priority: 3}
	if events[0].Severity == "critical" {
		p.Title, p.Tags, p.Priority = i18n.T("Urgence sur "+machine), []string{"rotating_light"}, 4
	}
	for i, e := range events {
		if i == 3 {
			p.Message += i18n.T(fmt.Sprintf("\n… et %d de plus, à voir dans Hune", len(events)-3))
			break
		}
		if i > 0 {
			p.Message += "\n"
		}
		p.Message += i18n.T(e.Message)
	}
	return p
}

func (n *Notifier) topic() string {
	n.mu.Lock()
	defer n.mu.Unlock()
	return n.s.PhoneTopic
}

// Phone donne le code secret à recopier ou à scanner avec le téléphone.
func (n *Notifier) Phone() (PhoneLink, error) {
	t := n.topic()
	if t == "" {
		return PhoneLink{}, ErrPhoneOff
	}
	return PhoneLink{Topic: t}, nil
}

// TestDelay : le temps de verrouiller le téléphone. Sur Android, ntfy n'affiche rien pour un
// abonnement dont la page est ouverte, et c'est justement là que mène « Relier ce téléphone ».
const TestDelay = 10 * time.Second

// ntfyDailyLimit : code d'erreur de ntfy quand la limite de messages du jour est atteinte.
const ntfyDailyLimit = 42908

// TestPhone demande à ntfy une notification d'essai, qui part après TestDelay (ntfy regarde sa file toutes les 10 s : compter 10 à 20 s).
func (n *Notifier) TestPhone(ctx context.Context) error {
	t := n.topic()
	if t == "" {
		return ErrPhoneOff
	}
	err := n.sendPhone(ctx, push{Topic: t, Delay: TestDelay.String(), Title: i18n.T("Hune est relié à ce téléphone"), Priority: 4, Tags: []string{"white_check_mark"},
		Message: i18n.T("Les alertes de " + n.machine + " arriveront ici.")})
	n.record(&n.phone, err)
	return err
}

// tooMany traduit un refus de ntfy : limite du jour, ou seulement trop de messages d'un coup.
func tooMany(body io.Reader) error {
	var e struct {
		Code int `json:"code"`
	}
	_ = json.NewDecoder(io.LimitReader(body, 4096)).Decode(&e)
	if e.Code == ntfyDailyLimit {
		return errors.New("trop de notifications envoyées aujourd’hui, ntfy les refuse jusqu’à demain")
	}
	return errors.New("trop de notifications d’un coup, ntfy les refuse. Réessaie dans quelques minutes")
}

func (n *Notifier) sendPhone(ctx context.Context, p push) error {
	body, _ := json.Marshal(p)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, n.ntfyURL, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := n.client.Do(req)
	if err != nil {
		return errors.New("ntfy injoignable (connexion Internet ?)")
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusTooManyRequests:
		return tooMany(res.Body)
	case res.StatusCode >= 300:
		return fmt.Errorf("ntfy a répondu %d", res.StatusCode)
	}
	return nil
}
