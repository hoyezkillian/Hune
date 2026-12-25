package live

// Avant le live : les programmes gourmands sont proposés à la fermeture.
// Rien n'est fermé sans ton clic. Les programmes du système, OBS, le jeu en
// cours et Hune lui-même ne sont jamais proposés.

import (
	"context"
	"errors"

	"github.com/hoyezkillian/hune/agent/internal/procs"
)

// Heavy : un programme proposé à la fermeture.
type Heavy struct {
	Name       string  `json:"name"`
	Count      int     `json:"count"`
	CPUPercent float64 `json:"cpuPercent"`
	RAMMB      float64 `json:"ramMb"`
	Checked    bool    `json:"checked"` // coché par défaut (Discord, Spotify… ne le sont pas)
}

// ProcInfo : ce que HUNE Network sait des programmes (regroupés par nom).
type ProcInfo struct {
	Name       string
	Count      int
	CPUPercent float64
	RAMMB      float64
}

// Jamais proposés : le système et nous (procs.System), et les outils du stream.
var protected = append([]string{
	"obs64", "obs32", "obs", "obs-browser-page", "steam", "steamwebhelper", "voicemeeter", "voicemeeter8x64",
	"voicemeeterpro", "nvidia broadcast", "streamer.bot",
}, procs.System...)

// Proposés mais pas cochés : utiles pendant un live.
var keepByDefault = []string{"discord", "spotify", "chatterino", "streamlabs chatbot", "elgato", "stream deck", "streamdeck", "goxlr", "wave link"}

// Propose garde les programmes qui pèsent (≥ 3 % de CPU ou ≥ 700 Mo de RAM),
// sauf ceux protégés et ceux du jeu en cours (game = nom de processus à épargner).
func Propose(running []ProcInfo, spare []string) []Heavy {
	out := []Heavy{}
	seen := map[string]bool{}
	for _, p := range running {
		b := procs.BaseName(p.Name)
		if b == "" || seen[b] || procs.In(b, protected) || procs.In(b, spare) {
			continue
		}
		if p.CPUPercent < 3 && p.RAMMB < 700 {
			continue
		}
		seen[b] = true
		out = append(out, Heavy{Name: p.Name, Count: max(1, p.Count), CPUPercent: p.CPUPercent, RAMMB: p.RAMMB, Checked: !procs.In(b, keepByDefault)})
	}
	return out
}

// Close ferme tous les processus portant ces noms et renvoie leur nombre.
func Close(ctx context.Context, names []string) (int, error) {
	closed, _, err := ClosePrograms(ctx, names)
	return closed, err
}

// ClosePrograms ferme tous les processus portant ces noms. Les noms protégés sont refusés.
// Renvoie le nombre de processus et de programmes fermés (Chrome : un programme, des dizaines de processus).
func ClosePrograms(ctx context.Context, names []string) (closed, programs int, err error) {
	for _, n := range names {
		if procs.In(n, protected) {
			return 0, 0, errors.New("« " + n + " » ne peut pas être fermé d'ici")
		}
	}
	var refused error
	for _, name := range names {
		n, lastErr, err := procs.Kill(ctx, []string{name})
		if err != nil {
			return closed, programs, err
		}
		if n > 0 {
			closed += n
			programs++
		} else if lastErr != nil {
			refused = lastErr
		}
	}
	if closed == 0 && refused != nil {
		return 0, 0, errors.New("fermeture refusée par Windows (programme lancé en administrateur ?)")
	}
	return closed, programs, nil
}

// Protected dit si un programme ne doit jamais être fermé par Hune (système, OBS, Hune…).
func Protected(name string) bool { return procs.In(name, protected) }
