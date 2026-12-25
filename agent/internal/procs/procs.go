// Package procs ferme des programmes par leur nom, avec une liste de noms protégés
// (le système et Hune) qu'on ne ferme jamais. Partagé par le Mode Live et les alertes.
package procs

import (
	"context"
	"os"
	"path/filepath"
	"strings"

	"github.com/shirou/gopsutil/v4/process"
)

// System : jamais fermés. Sans eux, la session, le réseau ou le PC s'arrête.
var System = []string{
	// Windows
	"system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "lsaiso", "svchost", "dwm", "explorer",
	"fontdrvhost", "memory compression", "sihost", "taskhostw", "ctfmon", "runtimebroker", "searchhost", "startmenuexperiencehost",
	"shellexperiencehost", "textinputhost", "audiodg", "spoolsv", "msmpeng", "nissrv", "securityhealthservice", "smartscreen",
	"conhost", "dllhost", "wmiprvse", "systemsettings", "applicationframehost", "lockapp", "widgets", "nvcontainer", "nvdisplay.container",
	// Linux
	"kworker", "systemd", "init", "sshd", "sshd-session", "dbus-daemon", "dbus-broker", "networkmanager", "systemd-logind", "systemd-journald",
	"systemd-resolved", "systemd-networkd", "systemd-udevd", "dockerd", "containerd", "tailscaled", "xorg", "gnome-shell", "cinnamon", "lightdm", "gdm3",
	// nous
	"hune", "dash-safety",
}

// Le fichier de Hune peut porter un autre nom : « Hune (1).exe », « Hune-Essai.exe ».
func init() {
	if exe, err := os.Executable(); err == nil {
		self = BaseName(filepath.Base(exe))
		System = append(System, self)
	}
}

var self string

// IsHune : ce programme est-il Hune lui-même ?
func IsHune(name string) bool { b := BaseName(name); return b == "hune" || b == self }

// BaseName : "Chrome.EXE" → "chrome".
func BaseName(n string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(n)), ".exe")
}

// In dit si le programme est dans la liste.
func In(name string, list []string) bool {
	b := BaseName(name)
	for _, p := range list {
		if b == BaseName(p) {
			return true
		}
	}
	return false
}

// Kill ferme tous les processus portant ces noms et renvoie le nombre de processus fermés.
// L'appelant vérifie avant que les noms ne sont pas protégés ; le système l'est toujours.
// lastErr garde le dernier refus (souvent un programme lancé en administrateur).
func Kill(ctx context.Context, names []string) (closed int, lastErr error, err error) {
	want := map[string]bool{}
	for _, n := range names {
		if b := BaseName(n); b != "" && !In(b, System) {
			want[b] = true
		}
	}
	if len(want) == 0 {
		return 0, nil, nil
	}
	all, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return 0, nil, err
	}
	self := int32(os.Getpid())
	for _, p := range all {
		if p.Pid == self {
			continue
		}
		n, err := p.NameWithContext(ctx)
		if err != nil || !want[BaseName(n)] {
			continue
		}
		if err := p.KillWithContext(ctx); err != nil {
			lastErr = err
			continue
		}
		closed++
	}
	return closed, lastErr, nil
}
