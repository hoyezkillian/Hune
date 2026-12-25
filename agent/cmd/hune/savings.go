package main

import (
	"encoding/json"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/actions"
	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/savings"
)

// « Tu as économisé » : quelles actions comptent (package savings). Pour une nouvelle fonction :
//  1. une ligne dans savings.Actions : l'appli ou l'onglet évité ;
//  2. une ligne ici, si l'action est finie quand la route répond ;
//     sinon (tâche longue, raccourci…) un appel à savingsMod.Done("…") une fois le travail fait.

// savingsRules : les routes observées. Seule une demande qui a réussi est comptée.
func savingsRules(live func() bool) map[string]savings.Rule {
	did := savings.Did
	return map[string]savings.Rule{
		// HUNE Studio
		"POST /api/live/start":                       countLiveStart,
		"POST /api/live/stop":                        did("obs"),
		"POST /api/live/close":                       countLiveClose,
		"POST /api/live/channel":                     did("twitch-channel"),
		"PUT /api/twitch/channel":                    did("twitch-channel"),
		"GET /api/twitch/chat":                       chatWatch(live, time.Now),
		"POST /api/twitch/plans":                     did("plan"),
		"POST /api/twitch/ideas":                     did("note"),
		"POST /api/live/obs/switch":                  did("obs"),
		"POST /api/live/obs/scenes":                  did("obs"),
		"PUT /api/live/obs/scenes":                   did("obs"),
		"DELETE /api/live/obs/scenes":                did("obs"),
		"POST /api/live/obs/items":                   did("obs"),
		"PUT /api/live/obs/items":                    did("obs"),
		"DELETE /api/live/obs/items":                 did("obs"),
		"PUT /api/live/obs/sound":                    did("obs"),
		"PUT /api/live/obs/transition":               did("obs"),
		"PUT /api/panel/sound":                       did("volume"),
		"POST /api/gaming/search":                    countSearch,
		"POST /api/gaming/tutorials":                 did("tutorial"),
		"POST /api/gaming/notes":                     did("note"),
		"POST /api/gaming/deals/refresh":             countDeals,
		"POST /api/scam/links":                       countLinks,
		"POST /api/care/clean":                       countClean,
		"GET /api/care/diagnosis":                    did("slow"),
		"POST /api/care/close":                       countCareClose,
		"POST /api/actions":                          countAction,
		"GET /api/gaming/games/{appid}/achievements": did("achievements"),
	}
}

// decode lit un corps JSON ; illisible, il reste vide et rien n'est compté.
func decode[T any](b []byte) T {
	var v T
	_ = json.Unmarshal(b, &v)
	return v
}

func countLiveStart(m *savings.Module, in, out []byte) {
	asked := decode[struct {
		Title, GameID string
		StartObs      bool
	}](in)
	if asked.StartObs {
		m.Done("obs")
	}
	// Un avertissement : Twitch a refusé le titre ou la catégorie.
	if (strings.TrimSpace(asked.Title) != "" || asked.GameID != "") && len(decode[struct{ Warnings []string }](out).Warnings) == 0 {
		m.Done("twitch-channel")
	}
}

func countLiveClose(m *savings.Module, _, out []byte) {
	m.Closed(decode[struct{ Programs int }](out).Programs, 0)
}

func countSearch(m *savings.Module, _, out []byte) {
	// Sans clé YouTube, Hune ne donne que des liens à ouvrir : aucun onglet évité.
	if len(decode[struct{ YouTube []any }](out).YouTube) > 0 {
		m.Done("youtube-search")
	}
}

func countDeals(m *savings.Module, _, out []byte) {
	if decode[struct{ State string }](out).State == "ok" {
		m.Done("deals")
	}
}

func countLinks(m *savings.Module, _, out []byte) {
	for _, f := range decode[[]struct{ Checked bool }](out) {
		if f.Checked {
			m.Done("link-check")
			return
		}
	}
}

func countClean(m *savings.Module, _, out []byte) {
	r := decode[struct {
		FreedBytes   int64
		TrashedCount int
	}](out)
	if r.FreedBytes > 0 || r.TrashedCount > 0 {
		m.Done("clean")
	}
}

func countCareClose(m *savings.Module, _, out []byte) {
	if decode[struct{ Closed bool }](out).Closed {
		m.Done("close-program")
		m.Closed(1, 0)
	}
}

func countAction(m *savings.Module, in, _ []byte) {
	switch decode[struct{ Kind string }](in).Kind {
	case actions.Block, actions.Unblock, actions.FirewallOn:
		m.Done("firewall")
	case actions.StartService, actions.StopService:
		m.Done("service")
	case actions.CloseProgram:
		m.Done("close-program")
		m.Closed(1, 0)
	}
}

const (
	chatEnough = 5 * time.Minute  // moins longtemps, le chat n'a pas vraiment été suivi
	chatGap    = 40 * time.Second // la page redemande au plus tard toutes les 25 s
)

// chatWatch : la page ne lit le chat que lorsqu'il est affiché. Il compte après 5 min
// d'affichage pendant un live, jamais parce que la page Studio a été ouverte.
func chatWatch(live func() bool, now func() time.Time) savings.Rule {
	var mu sync.Mutex
	var day string
	var last time.Time
	var shown time.Duration
	var counted bool
	return func(m *savings.Module, _, _ []byte) {
		if !live() {
			return
		}
		mu.Lock()
		defer mu.Unlock()
		t := now()
		if d := t.Format(time.DateOnly); d != day {
			day, shown, counted = d, 0, false
		}
		if gap := t.Sub(last); gap < chatGap {
			shown += gap
		}
		last = t
		if shown >= chatEnough && !counted {
			counted = true
			m.Done("twitch-chat")
		}
	}
}

// countShortcuts : raccourcis clavier et Stream Deck. Les modes se comptent eux-mêmes (countModes).
func countShortcuts(m *savings.Module) func(id, msg string) {
	return func(id, msg string) {
		group, _, _ := strings.Cut(id, ":")
		// Le premier appui sur « Live » ne fait rien : il demande de confirmer.
		if (group == "scene" || group == "sound" || group == "live") && !strings.HasPrefix(msg, "appuie encore") {
			m.Done("obs")
		}
	}
}

func countModes(m *savings.Module) func([]modes.Result) {
	return func(res []modes.Result) {
		n := 0
		for _, r := range res {
			if r.Action == "closed" {
				n++
			}
		}
		m.Closed(n, 0)
	}
}

func countEditor(m *savings.Module) func(kind string) {
	return func(kind string) {
		switch kind { // les envois sont comptés par countUpload
		case "export":
			m.Done("video-export")
		case "captions":
			m.Done("captions")
		case "download":
			m.Done("vod-download")
		}
	}
}

// countToolbox : la page « Outils ». Chaque type de tâche a son site évité.
func countToolbox(m *savings.Module) func(kind string) {
	return func(kind string) {
		switch kind {
		case "discord":
			m.Done("compress")
		case "mp4", "mp3", "gif", "image":
			m.Done("convert")
		case "pdf", "capture":
			m.Done(kind)
		case "link":
			m.Done("video-link")
		}
	}
}

func countUpload(m *savings.Module, r editor.UploadResult) {
	if !r.OK {
		return
	}
	if r.Platform == "TikTok" {
		m.Done("tiktok-upload")
	} else {
		m.Done("youtube-upload")
	}
}
