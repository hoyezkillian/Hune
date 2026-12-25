//go:build windows

package autostart

import (
	"errors"
	"os"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

const (
	runKey = `Software\Microsoft\Windows\CurrentVersion\Run`
	// Quand on coupe un programme depuis le Gestionnaire des tâches (ou Paramètres ›
	// Applications › Démarrage), Windows garde la ligne de Run et le note ici.
	approvedKey = `Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run`
	valueName   = "Hune"
)

type runEntry struct{ exe, name string }

func newEntry() entry {
	if winstore.Active() {
		return storeEntry{}
	}
	exe, err := os.Executable()
	if err != nil {
		return nil
	}
	return runEntry{exe: exe, name: valueName}
}

// storeEntry : version du Microsoft Store. Windows n'y lit pas la clé Run ; c'est la tâche de
// démarrage déclarée par le paquet qu'on allume ou qu'on éteint.
type storeEntry struct{}

func (storeEntry) enabled() (bool, error) {
	s, err := winstore.StartupState()
	return s == winstore.TaskOn || s == winstore.TaskOnByPolicy, err
}

func (storeEntry) enable() error {
	s, err := winstore.SetStartup(true)
	if err == nil && s != winstore.TaskOn && s != winstore.TaskOnByPolicy {
		return errOffByUser
	}
	return err
}

func (storeEntry) disable() error {
	_, err := winstore.SetStartup(false)
	return err
}

func (storeEntry) repair() error { return nil }

// command renvoie la ligne inscrite dans Windows, "" s'il n'y en a pas.
func (r runEntry) command() (string, error) {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer k.Close()
	v, _, err := k.GetStringValue(r.name)
	if errors.Is(err, registry.ErrNotExist) {
		return "", nil
	}
	return v, err
}

func (r runEntry) enabled() (bool, error) {
	cmd, err := r.command()
	if err != nil || cmd == "" {
		return false, err
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, approvedKey, registry.QUERY_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	defer k.Close()
	b, _, err := k.GetBinaryValue(r.name)
	if errors.Is(err, registry.ErrNotExist) {
		return true, nil
	}
	// Premier octet impair (03) = coupé par l'utilisateur ; pair (02) = autorisé.
	return err == nil && (len(b) == 0 || b[0]&1 == 0), err
}

func (r runEntry) write() error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	return k.SetStringValue(r.name, windows.ComposeCommandLine([]string{r.exe, Flag}))
}

func (r runEntry) enable() error {
	if err := r.write(); err != nil {
		return err
	}
	return remove(approvedKey, r.name) // lève un ancien « Désactivé » du Gestionnaire des tâches
}

func (r runEntry) disable() error {
	return errors.Join(remove(runKey, r.name), remove(approvedKey, r.name))
}

func (r runEntry) repair() error {
	cmd, err := r.command()
	if err != nil || cmd == "" {
		return err
	}
	args, err := windows.DecomposeCommandLine(cmd)
	if err == nil && len(args) > 0 {
		if _, err := os.Stat(args[0]); !errors.Is(err, os.ErrNotExist) {
			return nil // l'ancien fichier est toujours là : c'est lui que l'utilisateur a choisi
		}
	}
	return r.write()
}

func remove(key, name string) error {
	k, err := registry.OpenKey(registry.CURRENT_USER, key, registry.SET_VALUE)
	if errors.Is(err, registry.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	defer k.Close()
	if err := k.DeleteValue(name); err != nil && !errors.Is(err, registry.ErrNotExist) {
		return err
	}
	return nil
}
