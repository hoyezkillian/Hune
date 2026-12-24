package main

import (
	"context"
	"net"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/live"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/shortcuts"
)

// liveShortcuts : scènes, sons, live et enregistrement d'OBS.
type liveShortcuts struct{ *live.Module }

func (l liveShortcuts) Actions(ctx context.Context) []shortcuts.Action {
	var out []shortcuts.Action
	for _, a := range l.Module.QuickActions(ctx) {
		out = append(out, shortcuts.Action(a))
	}
	return out
}

func (l liveShortcuts) Run(ctx context.Context, id string) (string, bool, error) {
	return l.Module.RunQuick(ctx, id)
}

// modeShortcuts : les modes déjà réglés (Jeu, Travail, Soirée).
type modeShortcuts struct{ *modes.Module }

var modeLabels = map[string]string{"game": "Mode Jeu", "work": "Mode Travail", "evening": "Mode Soirée"}

func (m modeShortcuts) Actions(context.Context) []shortcuts.Action {
	var out []shortcuts.Action
	ov := m.Module.Overview()
	for _, md := range ov.Modes {
		if ov.Available && md.Configured {
			out = append(out, shortcuts.Action{ID: "mode:" + md.ID, Group: "mode", Label: modeLabels[md.ID]})
		}
	}
	return out
}

func (m modeShortcuts) Run(ctx context.Context, id string) (string, bool, error) {
	id, ok := strings.CutPrefix(id, "mode:")
	if !ok || modeLabels[id] == "" {
		return "", false, nil
	}
	_, err := m.Module.Start(ctx, id)
	return "lancé", true, err
}

// localURL : l'adresse de Hune vue de ce PC, même s'il écoute sur tout le réseau.
func localURL(addr string) string {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "http://" + addr
	}
	if ip := net.ParseIP(host); host == "" || ip != nil && ip.IsUnspecified() {
		host = "127.0.0.1"
	}
	return "http://" + net.JoinHostPort(host, port)
}
