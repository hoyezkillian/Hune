package main

import (
	"context"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/notices"
	"github.com/hoyezkillian/hune/agent/internal/reminders"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Ce que les autres modules montrent dans les petites notifications de Hune (package notices).

// noticeAlerts : un relevé = une notification. Les événements déjà anciens (premier lancement,
// journal relu) n'en font pas.
func noticeAlerts(n *notices.Module, added []security.Event) {
	var worst security.Event
	count := 0
	for _, e := range added {
		if e.Severity != "warning" && e.Severity != "critical" || time.Since(e.Time) > 10*time.Minute {
			continue
		}
		if count++; count == 1 || e.Severity == "critical" && worst.Severity != "critical" {
			worst = e
		}
	}
	if count == 0 {
		return
	}
	title := "À regarder"
	if worst.Severity == "critical" {
		title = "Important"
	}
	body := i18n.T(worst.Message)
	if count > 1 {
		body += "\n" + i18n.T(text.Count(count-1, "Et %d autre(s) alerte(s)."))
	}
	n.Add(notices.Notice{Kind: notices.KindAlert, Tone: worst.Severity, Title: i18n.T(title), Text: body, Route: "security", Anchor: "history"})
}

// noticeTask : un travail long vient de finir. Le reste (une capture…) se voit déjà.
func noticeTask(n *notices.Module) func(kind string) {
	type done struct{ title, text, route, anchor string }
	tasks := map[string]done{
		"export":   {"Ta vidéo est prête", "Elle t’attend dans HUNE Editor.", "editor", ""},
		"download": {"Ta rediffusion est téléchargée", "Tu peux la monter dans HUNE Editor.", "editor", ""},
		"captions": {"Tes sous-titres sont prêts", "Ils t’attendent dans HUNE Editor.", "editor", ""},
		"discord":  {"Ton fichier est allégé", "Il t’attend dans les Outils.", "tools", ""},
		"mp4":      {"Ton fichier est converti", "Il t’attend dans les Outils.", "tools", ""},
		"mp3":      {"Ton fichier est converti", "Il t’attend dans les Outils.", "tools", ""},
		"gif":      {"Ton fichier est converti", "Il t’attend dans les Outils.", "tools", ""},
		"link":     {"Ta vidéo est téléchargée", "Elle t’attend dans les Outils.", "tools", ""},
	}
	return func(kind string) {
		if d, ok := tasks[kind]; ok {
			n.Add(notices.Notice{Kind: notices.KindTask, Title: i18n.T(d.title), Text: i18n.T(d.text), Route: d.route, Anchor: d.anchor})
		}
	}
}

// noticeUpload ne reprend jamais le texte d'une erreur, comme sur le téléphone (phone.go).
func noticeUpload(n *notices.Module, r editor.UploadResult) {
	out := notices.Notice{Kind: notices.KindTask, Title: i18n.T("Vidéo envoyée sur " + r.Platform), Text: r.Name, Route: "editor"}
	if !r.OK {
		out.Title, out.Tone = i18n.T("Envoi raté sur "+r.Platform), "warning"
	}
	n.Add(out)
}

// reminderText : ce qu'on lit hors de la page. En retard, l'heure prévue est dite.
func reminderText(r reminders.Rung) string {
	if !r.Late() {
		return r.Text
	}
	at := r.At.Local()
	if at.Format(time.DateOnly) == time.Now().Format(time.DateOnly) {
		return r.Text + "\n" + i18n.T("C’était prévu à "+at.Format("15:04")+".")
	}
	return r.Text + "\n" + i18n.T("C’était prévu le "+at.Format("02/01")+" à "+at.Format("15:04")+".")
}

func pinnedReminders(m *reminders.Module) func() []notices.Notice {
	return func() []notices.Notice {
		var out []notices.Notice
		for _, r := range m.Rung() {
			out = append(out, notices.Notice{Kind: notices.KindReminder, Title: r.Text, Ref: r.ID, At: r.At})
		}
		return out
	}
}

// ringReminder prévient sur ce PC, et laisse Hune compter l'appli d'alarme évitée.
func ringReminder(ctx context.Context, n *notices.Module, counted func()) func(reminders.Rung) {
	return func(r reminders.Rung) {
		go n.Desktop(ctx, i18n.T("Rappel"), reminderText(r))
		counted()
	}
}
