package main

import (
	"context"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/clips"
	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
)

// Ce que les autres modules envoient sur le téléphone (package alerts, phone.go).

func twitchLink(channel string) string {
	if channel == "" {
		return ""
	}
	return "https://www.twitch.tv/" + channel
}

func phoneLive(ctx context.Context, n *alerts.Notifier, tw *twitch.Module) func(channel, title, game string) {
	return func(channel, title, game string) {
		// Hune relancé en plein live : ce n'est pas un début.
		if l := tw.LiveNow(); l != nil && time.Since(l.StartedAt) > 15*time.Minute {
			return
		}
		text := title
		if game != "" {
			text = strings.TrimPrefix(title+" · "+game, " · ")
		}
		if text == "" {
			text = "C’est parti !"
		}
		go n.SendPhone(ctx, alerts.KindLive, alerts.Message{Title: "Ton live a démarré", Text: text, Link: twitchLink(channel), Tag: "red_circle"})
	}
}

func phoneUpload(ctx context.Context, n *alerts.Notifier) func(editor.UploadResult) {
	return func(r editor.UploadResult) {
		go n.SendPhone(ctx, alerts.KindUpload, uploadMessage(r))
	}
}

// uploadMessage ne reprend jamais le texte d'une erreur : il peut contenir une adresse
// d'envoi secrète ou un dossier du PC.
func uploadMessage(r editor.UploadResult) alerts.Message {
	switch {
	case !r.OK:
		return alerts.Message{Title: "Envoi raté sur " + r.Platform, Text: r.Name + "\nOuvre Hune sur ton PC pour voir pourquoi.", Tag: "x"}
	case r.Platform == "TikTok": // TikTok la range dans les brouillons : il reste à la publier
		return alerts.Message{Title: "Vidéo envoyée sur TikTok", Text: r.Name + "\nElle t’attend dans l’appli TikTok : il reste à la publier.", Tag: "white_check_mark"}
	default:
		return alerts.Message{Title: "Vidéo envoyée sur " + r.Platform, Text: r.Name, Link: r.Link, Tag: "white_check_mark"}
	}
}

// phoneChat ne garde que les messages des spectateurs : ni les tiens, ni les robots, ni leurs commandes.
func phoneChat(ctx context.Context, n *alerts.Notifier) func(twitch.ChatMessage) {
	digest := alerts.NewChatDigest(ctx, n)
	return func(c twitch.ChatMessage) {
		if forPhone(c) {
			digest.Add(c.Name, c.Text)
		}
	}
}

func forPhone(c twitch.ChatMessage) bool {
	return !slices.Contains(c.Badges, "broadcaster") && !clips.IsBot(c.Login) && !strings.HasPrefix(c.Text, "!")
}
