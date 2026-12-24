package main

import (
	"strings"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
)

func TestForPhone(t *testing.T) {
	for _, c := range []struct {
		m    twitch.ChatMessage
		want bool
	}{
		{twitch.ChatMessage{Login: "lea", Text: "salut !"}, true},
		{twitch.ChatMessage{Login: "keywoz", Text: "coucou", Badges: []string{"broadcaster"}}, false},
		{twitch.ChatMessage{Login: "Nightbot", Text: "Rejoins le Discord"}, false},
		{twitch.ChatMessage{Login: "lea", Text: "!uptime"}, false},
	} {
		if got := forPhone(c.m); got != c.want {
			t.Errorf("%+v : %v", c.m, got)
		}
	}
}

func TestUploadMessage(t *testing.T) {
	if m := uploadMessage(editor.UploadResult{Platform: "YouTube", Name: "clip", Link: "https://youtu.be/x", OK: true}); m.Link == "" || !strings.Contains(m.Title, "envoyée") {
		t.Errorf("YouTube : %+v", m)
	}
	if m := uploadMessage(editor.UploadResult{Platform: "TikTok", Name: "clip", OK: true}); !strings.Contains(m.Text, "publier") {
		t.Errorf("TikTok : %+v", m)
	}
	if m := uploadMessage(editor.UploadResult{Platform: "YouTube", Name: "clip"}); !strings.Contains(m.Title, "raté") {
		t.Errorf("échec : %+v", m)
	}
}
