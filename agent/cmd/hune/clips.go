package main

import (
	"context"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/clips"
	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
)

// obsName : le nom qu'OBS donne à un enregistrement, l'heure de début (2026-12-24 21-04-11.mkv).
var obsName = regexp.MustCompile(`^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$`)

// recordingSource retrouve le début (nom du fichier) et la fin (dernière écriture) d'un enregistrement.
func recordingSource(f editor.Media) (clips.Source, bool) {
	name := strings.TrimSuffix(f.Name, filepath.Ext(f.Name))
	if !obsName.MatchString(name) {
		return clips.Source{}, false
	}
	start, err := time.ParseInLocation("2006-01-02 15-04-05", name, time.Local)
	d := f.ModTime.Sub(start)
	if err != nil || d <= 0 || d > 14*time.Hour { // fichier recopié plus tard : sa date ne dit plus rien
		return clips.Source{}, false
	}
	return clips.Source{ID: f.ID, Title: "Enregistrement du " + start.Format("02/01 à 15:04"), Start: start, Duration: int(d.Seconds())}, true
}

// clipDeps : les vidéos de HUNE Editor, rediffusions d'abord.
func clipDeps(ed *editor.Module, tw *twitch.Module) clips.Deps {
	return clips.Deps{
		Sources: func(ctx context.Context) []clips.Source {
			ov := ed.Overview(ctx)
			var out []clips.Source
			for _, v := range ov.Vods {
				s := clips.Source{ID: "twitch/" + v.ID, Title: v.Title, ThumbnailURL: v.ThumbnailURL, Start: v.CreatedAt, Duration: v.DurationSeconds}
				if v.Media != nil {
					s.ID = v.Media.ID
				}
				out = append(out, s)
			}
			for _, f := range ov.Recordings {
				if s, ok := recordingSource(f); ok {
					out = append(out, s)
				}
			}
			return out
		},
		OnAir: func() bool { return tw.LiveNow() != nil },
	}
}
