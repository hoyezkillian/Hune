package live

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

// launchOBS ouvre OBS par son raccourci du menu Démarrer, confié à l'Explorateur : OBS démarre
// ainsi sans les droits administrateur, même si Hune les a. Sans raccourci (version Steam…),
// on lance obs64.exe depuis son dossier, car il y cherche ses fichiers de langue.
func launchOBS() error {
	if link := obsShortcut(); link != "" {
		// explorer.exe rend la main avec un code d'erreur même quand tout va bien : on n'attend pas.
		return start(exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), link))
	}
	for _, exe := range obsPrograms() {
		if _, err := os.Stat(exe); err == nil {
			cmd := exec.Command(exe)
			cmd.Dir = filepath.Dir(exe)
			return start(cmd)
		}
	}
	return errNoOBS
}

func start(cmd *exec.Cmd) error {
	if err := cmd.Start(); err != nil {
		return errors.New("impossible de lancer OBS : ouvre-le depuis le menu Démarrer")
	}
	return cmd.Process.Release()
}

func obsShortcut() string {
	for _, root := range []string{os.Getenv("ProgramData"), os.Getenv("APPDATA")} {
		if root == "" {
			continue
		}
		menu := filepath.Join(root, "Microsoft", "Windows", "Start Menu", "Programs")
		for _, pattern := range []string{filepath.Join(menu, "OBS Studio", "OBS Studio*.lnk"), filepath.Join(menu, "OBS Studio*.lnk")} {
			found, _ := filepath.Glob(pattern)
			for _, f := range found {
				if !strings.Contains(strings.ToLower(filepath.Base(f)), "uninstall") {
					return f
				}
			}
		}
	}
	return ""
}

func obsPrograms() []string {
	var dirs []string
	for _, view := range []uint32{registry.WOW64_64KEY, registry.WOW64_32KEY} {
		if k, err := registry.OpenKey(registry.LOCAL_MACHINE, `SOFTWARE\OBS Studio`, registry.QUERY_VALUE|view); err == nil {
			if dir, _, err := k.GetStringValue(""); err == nil && dir != "" {
				dirs = append(dirs, dir)
			}
			k.Close()
		}
	}
	if pf := os.Getenv("ProgramFiles"); pf != "" {
		dirs = append(dirs, filepath.Join(pf, "obs-studio"))
	}
	if k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Valve\Steam`, registry.QUERY_VALUE); err == nil {
		if dir, _, err := k.GetStringValue("SteamPath"); err == nil && dir != "" {
			dirs = append(dirs, filepath.Join(filepath.FromSlash(dir), "steamapps", "common", "OBS Studio"))
		}
		k.Close()
	}
	for i, d := range dirs {
		dirs[i] = filepath.Join(d, "bin", "64bit", "obs64.exe")
	}
	return dirs
}
