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
	"net/http"

	"github.com/hoyezkillian/hune/agent/internal/security"
)

const ntfyServer = "https://ntfy.sh"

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
	Tags     []string `json:"tags,omitempty"` // noms d'emojis, affichés devant le titre
	Priority int      `json:"priority"`       // 3 = normale, 4 = haute
}

// buildPush réunit les événements d'un même relevé en une seule notification :
// ntfy limite le nombre de messages par jour, et dix alertes d'un coup ne se lisent pas.
// `events` vient de Pick : les plus graves d'abord.
func buildPush(topic, machine string, events []security.Event) push {
	p := push{Topic: topic, Title: "À surveiller sur " + machine, Tags: []string{"warning"}, Priority: 3}
	if events[0].Severity == "critical" {
		p.Title, p.Tags, p.Priority = "Urgence sur "+machine, []string{"rotating_light"}, 4
	}
	for i, e := range events {
		if i == 3 {
			p.Message += fmt.Sprintf("\n… et %d de plus, à voir dans Hune", len(events)-3)
			break
		}
		if i > 0 {
			p.Message += "\n"
		}
		p.Message += e.Message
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

// TestPhone envoie une notification d'essai.
func (n *Notifier) TestPhone(ctx context.Context) error {
	t := n.topic()
	if t == "" {
		return ErrPhoneOff
	}
	err := n.sendPhone(ctx, push{Topic: t, Title: "Hune est relié à ce téléphone", Priority: 4, Tags: []string{"white_check_mark"},
		Message: "Les alertes de " + n.machine + " arriveront ici."})
	n.record(&n.phone, err)
	return err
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
		return errors.New("trop de notifications envoyées aujourd’hui, ntfy les refuse jusqu’à demain")
	case res.StatusCode >= 300:
		return fmt.Errorf("ntfy a répondu %d", res.StatusCode)
	}
	return nil
}
