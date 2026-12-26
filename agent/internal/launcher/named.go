package launcher

import (
	"os/exec"
	"runtime"
)

// Navigateurs que l'on peut nommer dans une demande (« cherche … sur Brave ») : le programme sous
// Windows, puis les commandes sous Linux. La page n'envoie qu'un nom de cette liste, jamais un chemin.
var named = map[string]struct {
	exe      string
	commands []string
}{
	"brave":   {"brave.exe", []string{"brave-browser", "brave"}},
	"chrome":  {"chrome.exe", []string{"google-chrome", "google-chrome-stable"}},
	"edge":    {"msedge.exe", []string{"microsoft-edge", "microsoft-edge-stable"}},
	"firefox": {"firefox.exe", []string{"firefox"}},
	"opera":   {"opera.exe", []string{"opera"}},
	"vivaldi": {"vivaldi.exe", []string{"vivaldi", "vivaldi-stable"}},
}

// KnownBrowser indique si ce nom fait partie de la liste.
func KnownBrowser(name string) bool { _, ok := named[name]; return ok }

// OpenIn ouvre url dans le navigateur nommé. S'il n'est pas installé, le navigateur par défaut
// prend le relais et la réponse est false, pour que la page puisse le dire.
func OpenIn(name, url string) (bool, error) {
	if exe := findBrowser(name); exe != "" {
		if err := exec.Command(exe, url).Start(); err == nil {
			return true, nil
		}
	}
	return false, OpenBrowser(url)
}

func findBrowser(name string) string {
	b, ok := named[name]
	if !ok {
		return ""
	}
	if runtime.GOOS == "windows" {
		return installedExe(b.exe)
	}
	for _, c := range b.commands {
		if p, err := exec.LookPath(c); err == nil {
			return p
		}
	}
	return ""
}
