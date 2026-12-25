package main

import (
	"context"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/ask"
	"github.com/hoyezkillian/hune/agent/internal/brief"
	"github.com/hoyezkillian/hune/agent/internal/gaming"
	"github.com/hoyezkillian/hune/agent/internal/history"
	"github.com/hoyezkillian/hune/agent/internal/home"
	"github.com/hoyezkillian/hune/agent/internal/scam"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
)

// briefSources : les modules que le brief du matin interroge.
type briefSources struct {
	collector *system.Collector
	sec       *security.Collector
	store     *history.Store // nil sans historique
	home      *home.Module
	twitch    *twitch.Module
	gaming    *gaming.Module
}

// gather remplit les faits du brief à partir de chaque module.
func (s briefSources) gather(ctx context.Context) brief.Facts {
	now := time.Now()
	f := brief.Facts{Now: now, Name: s.collector.Machine().Name}

	// Sécurité : historique des 24 dernières heures et état du moment
	rep := s.sec.Report()
	f.Security.RiskScore, f.Security.RiskLevel = rep.Detection.Risk.Score, rep.Detection.Risk.Level
	if s.store != nil {
		if evs, err := s.store.List(ctx, "", now.Add(-24*time.Hour), 2000); err == nil {
			bySource := map[string]int{}
			for _, e := range evs {
				switch e.Severity {
				case "critical":
					f.Security.Critical24h++
				case "warning":
					f.Security.Warning24h++
				}
				if e.Kind == "login_failed" {
					f.Security.Failed24h++
					if e.SourceIP != "" {
						bySource[e.SourceIP]++
					}
				}
			}
			for src, n := range bySource {
				if n > f.Security.TopFailures {
					f.Security.TopSource, f.Security.TopFailures = src, n
				}
			}
		}
	}
	if p := rep.Protection; p.Available {
		// Avec un autre antivirus (Avast, Norton…), Windows coupe Defender : ce n'est pas un souci.
		if p.DefenderEnabled && !p.RealTime {
			f.Security.Issues = append(f.Security.Issues, "La protection en temps réel de l'antivirus est coupée")
		}
		if p.ThreatsActive > 0 {
			f.Security.Issues = append(f.Security.Issues, "Une menace détectée par l'antivirus n'est pas encore traitée")
		}
	}

	// PC : RAM, disques au-dessus du seuil, sauvegardes
	m := s.collector.Metrics()
	if m.RAMTotalGB > 0 {
		f.PC.RAMPercent = m.RAMUsedGB / m.RAMTotalGB * 100
	}
	th := home.DefaultThresholds()
	for _, d := range m.Disks {
		if d.TotalGB == 0 {
			continue
		}
		p := d.UsedGB / d.TotalGB * 100
		if p >= th.DiskWarning {
			f.PC.Disks = append(f.PC.Disks, brief.Disk{Mount: d.Mount, Percent: p, FreeGB: d.TotalGB - d.UsedGB, Critical: p >= th.DiskCritical})
		}
	}
	for _, j := range s.home.Backups.List() {
		switch j.LastStatus {
		case "failed":
			f.PC.BackupsFailed = append(f.PC.BackupsFailed, j.Name)
		case "success":
			f.PC.BackupsOK++
			if j.LastRun != nil && (f.PC.LastBackup == nil || j.LastRun.After(*f.PC.LastBackup)) {
				f.PC.LastBackup = j.LastRun
			}
		}
	}

	// Twitch : dernier live (48 h) et lives prévus aujourd'hui
	tw := s.twitch.Overview(ctx)
	f.Twitch.Configured = tw.Configured
	if tw.User != nil {
		f.Name = tw.User.DisplayName
	}
	for _, ss := range tw.Sessions {
		if now.Sub(ss.LastSeen) < 48*time.Hour {
			f.Twitch.LastLive = &brief.LiveRecap{Title: ss.Title, Game: ss.GameName, Start: ss.StartedAt,
				Minutes: int(ss.LastSeen.Sub(ss.StartedAt) / time.Minute), Peak: ss.PeakViewers, Avg: ss.AvgViewers}
			break
		}
	}
	endOfDay := time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, now.Location())
	for _, p := range tw.Plans {
		if !p.Start.Before(now) && p.Start.Before(endOfDay) {
			f.Twitch.PlansToday = append(f.Twitch.PlansToday, brief.Plan{At: p.Start, Title: p.Title, Game: p.Game})
		}
	}

	// Jeux : sessions détectées, dernier jeu, objectifs
	gm := s.gaming.Overview(ctx)
	f.Gaming.WeekMinutes, f.Gaming.TopGame = gm.SessionStats.WeekMinutes, gm.SessionStats.TopGame
	if f.Name == "" || f.Name == s.collector.Machine().Name {
		if gm.Steam.Profile != nil {
			f.Name = gm.Steam.Profile.PersonaName
		} else if len(gm.Steam.Users) > 0 && gm.Steam.Users[0].PersonaName != "" {
			f.Name = gm.Steam.Users[0].PersonaName
		}
	}
	yStart := time.Date(now.Year(), now.Month(), now.Day()-1, 0, 0, 0, 0, now.Location())
	today := yStart.AddDate(0, 0, 1)
	for _, ss := range gm.Sessions {
		if !ss.Start.Before(yStart) && ss.Start.Before(today) {
			f.Gaming.YesterdayMinutes += ss.Minutes
		}
	}
	var lastApp int
	if len(gm.Sessions) > 0 {
		last := gm.Sessions[0]
		f.Gaming.LastGame, f.Gaming.LastPlayed, f.Gaming.LastFPS, lastApp = last.Name, &last.End, last.FPSAvg, last.AppID
	} else {
		for _, g := range gm.Library {
			if g.LastPlayed != nil {
				f.Gaming.LastGame, f.Gaming.LastPlayed, lastApp = g.Name, g.LastPlayed, g.AppID
				break
			}
		}
	}
	for _, g := range gm.Goals {
		if !g.Done && g.AppID == lastApp && len(f.Gaming.Goals) < 3 {
			f.Gaming.Goals = append(f.Gaming.Goals, g.Title)
		}
	}
	return f
}

// briefAI : l'IA réglée dans HUNE Gaming sert aussi au brief.
func briefAI(g *gaming.Module) brief.AI {
	return func() (brief.Writer, string, bool) {
		a, model, ok := g.AI()
		return a, model, ok
	}
}

// localAI : la même IA, mais seulement si elle tourne sur ce PC (Ollama, LM Studio…).
// Sert au vérificateur d'arnaque, dont le message collé ne doit pas partir sur Internet.
func localAI(g *gaming.Module) scam.LocalAI {
	return func() (scam.Writer, bool) {
		a, _, ok := g.AI()
		return a, ok && a.OnThisPC()
	}
}

// askAI : l'IA réglée, en ligne ou non. La page prévient avant d'envoyer la phrase.
func askAI(g *gaming.Module) ask.AI {
	return func() (ask.Writer, bool) {
		a, _, ok := g.AI()
		return a, ok
	}
}
