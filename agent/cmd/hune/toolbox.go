package main

import (
	"context"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/shortcuts"
	"github.com/hoyezkillian/hune/agent/internal/toolbox"
)

// toolShortcuts : la capture d'écran depuis le clavier ou un Stream Deck.
type toolShortcuts struct{ *toolbox.Module }

func (t toolShortcuts) Actions(context.Context) []shortcuts.Action {
	if !t.Module.Overview().Windows {
		return nil
	}
	return []shortcuts.Action{
		{ID: "tool:capture", Group: "tool", Label: "Capturer tout l’écran"},
		{ID: "tool:snip", Group: "tool", Label: "Capturer une zone"},
	}
}

func (t toolShortcuts) Run(_ context.Context, id string) (string, bool, error) {
	id, ok := strings.CutPrefix(id, "tool:")
	switch {
	case ok && id == "capture":
		_, err := t.Module.Capture(0)
		return "faite, colle-la avec Ctrl+V", true, err
	case ok && id == "snip":
		return "choisis la zone", true, t.Module.Snip()
	}
	return "", false, nil
}
