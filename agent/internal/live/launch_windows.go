package live

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// launchOBS ouvre OBS, caché près de l'horloge si hidden. Le résultat dit s'il l'est vraiment.
// On lance obs64.exe depuis son dossier, car il y cherche ses fichiers de langue. S'il est rangé
// ailleurs, son raccourci du menu Démarrer l'ouvre avec sa fenêtre : un raccourci confié à
// l'Explorateur ne prend pas d'option.
func launchOBS(hidden bool) (bool, error) {
	for _, exe := range obsPrograms() {
		if _, err := os.Stat(exe); err == nil {
			return hidden, startOBS(exe, hidden)
		}
	}
	if link := obsShortcut(); link != "" {
		// explorer.exe rend la main avec un code d'erreur même quand tout va bien : on n'attend pas.
		return false, start(exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), link))
	}
	return false, errNoOBS
}

// startOBS donne l'Explorateur comme parent à OBS : il reçoit alors les droits habituels, même si
// Hune est administrateur. Un OBS administrateur ne pourrait plus être piloté par un Hune normal.
func startOBS(exe string, hidden bool) error {
	var args []string
	if hidden {
		args = []string{"--minimize-to-tray"}
	}
	command := func() *exec.Cmd {
		cmd := exec.Command(exe, args...)
		cmd.Dir = filepath.Dir(exe)
		return cmd
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(windows.GetShellWindow(), &pid); err == nil && pid != 0 {
		if shell, err := windows.OpenProcess(windows.PROCESS_CREATE_PROCESS|windows.PROCESS_DUP_HANDLE, false, pid); err == nil {
			defer windows.CloseHandle(shell)
			cmd := command()
			cmd.SysProcAttr = &syscall.SysProcAttr{ParentProcess: syscall.Handle(shell)}
			if start(cmd) == nil {
				return nil
			}
		}
	}
	return start(command())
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
