// Package launcher ouvre le dashboard au démarrage du .exe.
//
// Le "mode application" utilise une astuce des navigateurs Chromium (Edge, Chrome) :
// l'option --app=URL ouvre une fenêtre sans onglets ni barre d'adresse, qui ressemble
// à une vraie application de bureau. Edge est installé sur tous les Windows 10/11.
package launcher

import (
	"fmt"
	"github.com/hoyezkillian/hune/agent/internal/appdir"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Mode : comment ouvrir le dashboard.
type Mode string

const (
	ModeApp Mode = "app" // fenêtre d'application (Edge/Chrome --app)
	ModeWeb Mode = "web" // onglet dans le navigateur par défaut
)

// chromiumPath choisit le navigateur de la fenêtre « Application » : le navigateur par
// défaut s'il sait faire --app (Chrome, Edge, Brave, Vivaldi), sinon Edge ou Chrome.
// Renvoie "" si aucun n'est trouvé.
func chromiumPath() string {
	if p := defaultChromium(); p != "" {
		return p
	}
	var candidates []string
	switch runtime.GOOS {
	case "windows":
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
			base := os.Getenv(env)
			if base == "" {
				continue
			}
			candidates = append(candidates,
				filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
				filepath.Join(base, "Google", "Chrome", "Application", "chrome.exe"),
			)
		}
	case "darwin":
		candidates = []string{
			"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		}
	default:
		for _, name := range []string{"microsoft-edge", "google-chrome", "chromium", "chromium-browser"} {
			if p, err := exec.LookPath(name); err == nil {
				return p
			}
		}
	}
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return ""
}

// CanOpenApp indique si le mode application est disponible sur ce PC.
func CanOpenApp() bool { return chromiumPath() != "" }

// OpenLauncherWindow ouvre la fenêtre de choix (url), de la taille demandée, au milieu de l'écran.
func OpenLauncherWindow(url string, width, height int) error {
	return openApp(url, width, height, placeCenter)
}

// OpenAppWindow ouvre le dashboard dans une fenêtre d'application agrandie sur tout l'écran
// (width×height reste la taille de la fenêtre quand on la « restaure »).
func OpenAppWindow(url string, width, height int) error {
	return openApp(url, width, height, placeMaximize)
}

func openApp(url string, width, height int, p placement) error {
	exe := chromiumPath()
	if exe == "" {
		return fmt.Errorf("ni Edge ni Chrome trouvé")
	}
	args := appArgs(url, width, height, profileDir())
	if p == placeMaximize {
		args = append(args, "--start-maximized")
	} else if x, y, ok := screenCenter(width, height); ok {
		args = append(args, fmt.Sprintf("--window-position=%d,%d", x, y))
	}
	before := huneWindows()
	if err := exec.Command(exe, args...).Start(); err != nil {
		return err
	}
	go arrange(before, p)
	return nil
}

// appArgs : la fenêtre tourne dans un profil Edge/Chrome à part (dossier hune\browser),
// sans compte connecté. Sinon elle hérite du profil principal : compte Microsoft (école,
// travail), synchronisation, gestionnaire de mots de passe, qui s'affichent sur les champs
// de clé API (« La synchronisation du mot de passe est suspendue… »).
func appArgs(url string, width, height int, profile string) []string {
	args := []string{"--app=" + url, fmt.Sprintf("--window-size=%d,%d", width, height),
		"--no-first-run", "--no-default-browser-check", "--disable-sync"}
	if profile != "" {
		args = append(args, "--user-data-dir="+profile)
	}
	return args
}

// profileDir : %AppData%\hune\browser sous Windows, "" si introuvable.
func profileDir() string {
	dir := appdir.Dir()
	if dir == "" {
		return ""
	}
	p := filepath.Join(dir, "browser")
	if os.MkdirAll(p, 0o700) != nil {
		return ""
	}
	return p
}

// commandExe extrait le programme d'une commande du registre, par exemple
// "C:\Program Files\Google\Chrome\Application\chrome.exe" --single-argument %1,
// et le garde seulement si c'est un navigateur Chromium (qui comprend --app).
func commandExe(cmd string) string {
	cmd = strings.TrimSpace(cmd)
	var exe string
	if strings.HasPrefix(cmd, `"`) {
		if end := strings.Index(cmd[1:], `"`); end >= 0 {
			exe = cmd[1 : end+1]
		}
	} else if i := strings.Index(strings.ToLower(cmd), ".exe"); i >= 0 {
		exe = cmd[:i+4]
	}
	base := strings.ToLower(exe[strings.LastIndexAny(exe, `\/`)+1:])
	switch base {
	case "chrome.exe", "msedge.exe", "brave.exe", "vivaldi.exe":
		return exe
	}
	return ""
}

// OpenBrowser ouvre url dans le navigateur par défaut.
func OpenBrowser(url string) error {
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	default:
		return exec.Command("xdg-open", url).Start()
	}
}

// Open ouvre le dashboard selon le mode choisi (repli sur le navigateur si besoin).
func Open(mode Mode, url string) error {
	if mode == ModeApp && CanOpenApp() {
		return OpenAppWindow(url, 1280, 860)
	}
	return OpenBrowser(url)
}
