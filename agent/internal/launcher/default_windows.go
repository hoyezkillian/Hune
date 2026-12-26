//go:build windows

package launcher

import (
	"os"
	"strings"

	"golang.org/x/sys/windows/registry"
)

// defaultChromium lit le navigateur par défaut de Windows (choix de l'utilisateur pour
// les liens https) et renvoie son .exe s'il est basé sur Chromium, "" sinon (Firefox…).
func defaultChromium() string {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice`, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	progID, _, err := k.GetStringValue("ProgId")
	k.Close()
	if err != nil || progID == "" {
		return ""
	}
	c, err := registry.OpenKey(registry.CLASSES_ROOT, progID+`\shell\open\command`, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer c.Close()
	cmd, _, err := c.GetStringValue("")
	if err != nil {
		return ""
	}
	exe := commandExe(cmd)
	if _, err := os.Stat(exe); exe == "" || err != nil {
		return ""
	}
	return exe
}

// installedExe trouve un programme par la liste que Windows tient pour la commande « Exécuter »
// (App Paths) : chaque navigateur s'y inscrit, pour tout le PC ou pour cette personne. "" si absent.
func installedExe(exe string) string {
	for _, root := range []registry.Key{registry.CURRENT_USER, registry.LOCAL_MACHINE} {
		k, err := registry.OpenKey(root, `Software\Microsoft\Windows\CurrentVersion\App Paths\`+exe, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		path, _, err := k.GetStringValue("")
		k.Close()
		path = strings.Trim(path, `"`)
		if err != nil || path == "" {
			continue
		}
		if _, err := os.Stat(path); err == nil {
			return path
		}
	}
	return ""
}
