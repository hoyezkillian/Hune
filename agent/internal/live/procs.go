package live

// Avant le live : les programmes gourmands sont proposés à la fermeture.
// Rien n'est fermé sans ton clic. Les programmes du système, OBS, le jeu en
// cours et Hune lui-même ne sont jamais proposés.

import (
	"context"
	"errors"
	"os"
	"strings"

	"github.com/shirou/gopsutil/v4/process"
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

// Jamais proposés : le système, les outils du stream, et nous.
var protected = []string{
	"system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "svchost", "dwm", "explorer",
	"fontdrvhost", "memory compression", "sihost", "taskhostw", "ctfmon", "runtimebroker", "searchhost", "startmenuexperiencehost",
	"shellexperiencehost", "textinputhost", "audiodg", "spoolsv", "msmpeng", "nissrv", "securityhealthservice", "smartscreen",
	"conhost", "dllhost", "wmiprvse", "systemsettings", "applicationframehost", "lockapp", "widgets", "nvcontainer", "nvdisplay.container",
	"obs64", "obs32", "obs", "obs-browser-page", "hune", "dash-safety", "steam", "steamwebhelper", "voicemeeter", "voicemeeter8x64",
	"voicemeeterpro", "nvidia broadcast", "streamer.bot", "kworker", "systemd", "init",
}

// Proposés mais pas cochés : utiles pendant un live.
var keepByDefault = []string{"discord", "spotify", "chatterino", "streamlabs chatbot", "elgato", "stream deck", "streamdeck", "goxlr", "wave link"}

func baseName(n string) string {
	n = strings.ToLower(strings.TrimSpace(n))
	return strings.TrimSuffix(n, ".exe")
}

func inList(name string, list []string) bool {
	b := baseName(name)
	for _, p := range list {
		if b == baseName(p) {
			return true
		}
	}
	return false
}

// Propose garde les programmes qui pèsent (≥ 3 % de CPU ou ≥ 700 Mo de RAM),
// sauf ceux protégés et ceux du jeu en cours (game = nom de processus à épargner).
func Propose(procs []ProcInfo, spare []string) []Heavy {
	out := []Heavy{}
	seen := map[string]bool{}
	for _, p := range procs {
		b := baseName(p.Name)
		if b == "" || seen[b] || inList(b, protected) || inList(b, spare) {
			continue
		}
		if p.CPUPercent < 3 && p.RAMMB < 700 {
			continue
		}
		seen[b] = true
		out = append(out, Heavy{Name: p.Name, Count: max(1, p.Count), CPUPercent: p.CPUPercent, RAMMB: p.RAMMB, Checked: !inList(b, keepByDefault)})
	}
	return out
}

// Close ferme tous les processus portant ces noms. Les noms protégés sont refusés.
// Renvoie le nombre de processus fermés.
func Close(ctx context.Context, names []string) (int, error) {
	want := map[string]bool{}
	for _, n := range names {
		if inList(n, protected) {
			return 0, errors.New("« " + n + " » ne peut pas être fermé d'ici")
		}
		if b := baseName(n); b != "" {
			want[b] = true
		}
	}
	if len(want) == 0 {
		return 0, nil
	}
	procs, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return 0, err
	}
	self := int32(os.Getpid())
	closed := 0
	var lastErr error
	for _, p := range procs {
		if p.Pid == self {
			continue
		}
		n, err := p.NameWithContext(ctx)
		if err != nil || !want[baseName(n)] {
			continue
		}
		if err := p.KillWithContext(ctx); err != nil {
			lastErr = err
			continue
		}
		closed++
	}
	if closed == 0 && lastErr != nil {
		return 0, errors.New("fermeture refusée par Windows (programme lancé en administrateur ?)")
	}
	return closed, nil
}

// Protected dit si un programme ne doit jamais être fermé par Hune (système, OBS, Hune…).
func Protected(name string) bool { return inList(name, protected) }
