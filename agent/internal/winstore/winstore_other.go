//go:build !windows

package winstore

import "github.com/hoyezkillian/hune/agent/internal/env"

// Family : hors Windows, HUNE_STORE=1 fait semblant, pour voir l'interface de la version du Store.
func Family() string {
	if env.Get("HUNE_STORE") == "1" {
		return "Hune.Essai"
	}
	return ""
}

func localAppData() string { return "" }

// StartedByWindows : lancé tout seul à l'ouverture de la session.
func StartedByWindows() bool { return false }
