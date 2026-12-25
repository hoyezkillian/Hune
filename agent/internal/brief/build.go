package brief

import (
	"fmt"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Item : un point du brief.
type Item struct {
	Module string `json:"module"` // security, home, stream, gaming
	Level  string `json:"level"`  // ok, warning, critical
	Text   string `json:"text"`
	Href   string `json:"href"`
}

// Brief : GET /api/brief.
type Brief struct {
	Date        string    `json:"date"` // AAAA-MM-JJ, heure locale
	GeneratedAt time.Time `json:"generatedAt"`
	Greeting    string    `json:"greeting"`
	Headline    string    `json:"headline"`
	Items       []Item    `json:"items"`
	AIText      string    `json:"aiText"` // Markdown écrit par l'IA, vide sans IA
	Model       string    `json:"model"`
	AIError     string    `json:"aiError"`
}

// Build fait le brief sans IA : des phrases simples, tirées des chiffres.
func Build(f Facts) Brief {
	b := Brief{Date: f.Now.Format("2006-01-02"), GeneratedAt: f.Now.UTC(), Items: []Item{}}
	b.Greeting = greeting(f.Now)
	if f.Name != "" {
		b.Greeting += " " + f.Name
	}
	add := func(module, level, href, format string, a ...any) {
		b.Items = append(b.Items, Item{Module: module, Level: level, Text: fmt.Sprintf(format, a...), Href: href})
	}

	// Sécurité
	s := f.Security
	switch {
	case s.Critical24h > 0:
		add("security", "critical", "#/security", "%s critique%s dans l'historique depuis hier", plural(s.Critical24h, "alerte", "alertes"), sIf(s.Critical24h))
	case s.Failed24h > 0 && s.TopSource != "":
		add("security", "warning", "#/security", "%s de connexion depuis hier, surtout depuis %s (%d)", plural(s.Failed24h, "échec", "échecs"), s.TopSource, s.TopFailures)
	case s.Failed24h > 0:
		add("security", "warning", "#/security", "%s de connexion depuis hier", plural(s.Failed24h, "échec", "échecs"))
	default:
		add("security", "ok", "#/security", "Nuit calme : aucune tentative de connexion ratée")
	}
	for _, i := range s.Issues {
		add("security", "warning", "#/security", "%s", i)
	}
	if s.RiskLevel == "high" {
		add("security", "critical", "#/security", "Score de risque élevé : %d/100", s.RiskScore)
	}

	// PC et sauvegardes
	p := f.PC
	for _, d := range p.Disks {
		lvl := "warning"
		if d.Critical {
			lvl = "critical"
		}
		add("home", lvl, "#/home", "Disque %s plein à %.0f %% (%.0f Go libres)", d.Mount, d.Percent, d.FreeGB)
	}
	for _, n := range p.BackupsFailed {
		add("home", "critical", "#/home", "La sauvegarde « %s » a échoué", n)
	}
	if len(p.Disks) == 0 && len(p.BackupsFailed) == 0 {
		txt := fmt.Sprintf("PC en forme : RAM à %.0f %%, disques OK", p.RAMPercent)
		if p.LastBackup != nil {
			txt += ", dernière sauvegarde " + ago(f.Now, *p.LastBackup)
		}
		add("home", "ok", "#/home", "%s", txt)
	}

	// Twitch
	t := f.Twitch
	for _, pl := range t.PlansToday {
		txt := "Live prévu à " + pl.At.In(f.Now.Location()).Format("15 h 04") + " : " + pl.Title
		if pl.Game != "" {
			txt += " (" + pl.Game + ")"
		}
		add("stream", "ok", "#/stream", "%s", txt)
	}
	if l := t.LastLive; l != nil {
		add("stream", "ok", "#/stream", "Dernier live : %s de %s, pic à %d spectateurs (%d en moyenne)", l.Game, duration(l.Minutes), l.Peak, l.Avg)
	}

	// Jeux
	g := f.Gaming
	if g.YesterdayMinutes > 0 {
		add("gaming", "ok", "#/gaming", "Hier : %s de jeu, %s cette semaine", duration(g.YesterdayMinutes), duration(g.WeekMinutes))
	} else if g.WeekMinutes > 0 {
		add("gaming", "ok", "#/gaming", "%s de jeu cette semaine, surtout %s", duration(g.WeekMinutes), g.TopGame)
	} else if g.LastGame != "" && g.LastPlayed != nil && f.Now.Sub(*g.LastPlayed) > 5*24*time.Hour {
		add("gaming", "ok", "#/gaming", "Ça fait %d jours que tu n'as pas lancé %s", int(f.Now.Sub(*g.LastPlayed).Hours()/24), g.LastGame)
	}
	if len(g.Goals) > 0 {
		add("gaming", "ok", "#/gaming", "Objectif en cours : %s", g.Goals[0])
	}

	b.Headline = headline(b.Items, t.PlansToday)
	return b
}

func greeting(now time.Time) string {
	switch h := now.Hour(); {
	case h < 5 || h >= 18:
		return "Bonsoir"
	default:
		return "Bonjour"
	}
}

func headline(items []Item, plans []Plan) string {
	worst := "ok"
	for _, i := range items {
		if i.Level == "critical" {
			worst = "critical"
		} else if i.Level == "warning" && worst == "ok" {
			worst = "warning"
		}
	}
	h := map[string]string{"critical": "Un point à régler en priorité", "warning": "Quelques points à surveiller", "ok": "Tout roule"}[worst]
	if len(plans) > 0 {
		h += ", et live ce soir"
	}
	return h + "."
}

func plural(n int, one, many string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %s", n, many)
}

func sIf(n int) string {
	if n > 1 {
		return "s"
	}
	return ""
}

func duration(min int) string {
	h, m := min/60, min%60
	switch {
	case h == 0:
		return fmt.Sprintf("%d min", m)
	case m == 0:
		return fmt.Sprintf("%d h", h)
	}
	return fmt.Sprintf("%d h %02d", h, m)
}

func ago(now, t time.Time) string {
	d := now.Sub(t)
	switch {
	case d < time.Hour:
		return "il y a moins d'une heure"
	case d < 48*time.Hour:
		return fmt.Sprintf("il y a %d h", int(d.Hours()))
	}
	return fmt.Sprintf("il y a %d jours", int(d.Hours()/24))
}

// plain : le brief en texte simple (Discord sans IA, et base donnée à l'IA).
func (b Brief) plain() string {
	var sb strings.Builder
	sb.WriteString(i18n.T(b.Headline) + "\n")
	for _, i := range b.Items {
		mark := "•"
		switch i.Level {
		case "critical":
			mark = "🔴"
		case "warning":
			mark = "🟠"
		}
		sb.WriteString(mark + " " + i18n.T(i.Text) + "\n")
	}
	return strings.TrimSpace(sb.String())
}
