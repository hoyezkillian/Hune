package main

import (
	"context"
	"log"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/live"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/notices"
	"github.com/hoyezkillian/hune/agent/internal/panel"
	"github.com/hoyezkillian/hune/agent/internal/shortcuts"
	"github.com/hoyezkillian/hune/agent/internal/voice"
)

func voiceDeps(local bool, dir string, p *panel.Module, l *live.Module, m *modes.Module, n *notices.Module) voice.Deps {
	return voice.Deps{
		Local: local,
		Dir:   dir,
		// Les noms que l'on risque de dire : scènes d'OBS, puis programmes ouverts.
		Names: func(ctx context.Context) []string {
			var out []string
			for _, a := range l.QuickActions(ctx) {
				if a.Group == "scene" {
					out = append(out, a.Label)
				}
			}
			if !m.Available() {
				return out
			}
			if c, err := m.Choices(ctx); err == nil {
				for _, r := range c.Running {
					if r.Windowed {
						out = append(out, r.Label)
					}
				}
			}
			return out
		},
		ShowPanel: func() error {
			err := p.ShowVoice()
			if err != nil {
				log.Printf("panneau : %v", err)
				n.Desktop(context.Background(), i18n.T("Je ne peux pas te répondre ici"), i18n.T("Le panneau ne s’affiche pas. Ouvre la page Assistant de Hune pour me parler."))
			}
			return err
		},
	}
}

// voiceShortcuts : allumer ou couper le micro de l'Assistant, même en pleine partie.
type voiceShortcuts struct{ *voice.Module }

const voiceToggle = "voice:toggle"

func (v voiceShortcuts) Actions(context.Context) []shortcuts.Action {
	st := v.Module.State()
	if !st.On {
		return nil
	}
	return []shortcuts.Action{{ID: voiceToggle, Group: "panel", Label: "Parler à Hune", On: st.Phase == "listening", Mic: true}}
}

func (v voiceShortcuts) Run(_ context.Context, id string) (string, bool, error) {
	if id != voiceToggle {
		return "", false, nil
	}
	msg, err := v.Module.Shortcut()
	return msg, true, err
}
