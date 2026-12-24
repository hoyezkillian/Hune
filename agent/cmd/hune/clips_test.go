package main

import (
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/editor"
)

func TestRecordingSource(t *testing.T) {
	end := time.Date(2026, 12, 24, 23, 4, 11, 0, time.Local)
	s, ok := recordingSource(editor.Media{ID: "rec/2026-12-24 21-04-11.mkv", Name: "2026-12-24 21-04-11.mkv", ModTime: end})
	if !ok || s.Duration != 7200 || !s.Start.Equal(end.Add(-2*time.Hour)) {
		t.Errorf("enregistrement mal lu : %+v %v", s, ok)
	}
	for name, mod := range map[string]time.Time{
		"Replay 2026-12-24 21-04-11.mkv": end, // tampon de rediffusion : le nom donne la fin
		"vacances.mp4":                   end,
		"2026-12-20 21-04-11.mkv":        end, // recopié des jours plus tard
	} {
		if _, ok := recordingSource(editor.Media{Name: name, ModTime: mod}); ok {
			t.Errorf("%s ne devrait pas être retenu", name)
		}
	}
}
