//go:build !windows

package live

import (
	"errors"
	"os/exec"
	"runtime"
)

func launchOBS(hidden bool) (bool, error) {
	var args []string
	if hidden {
		args = []string{"--minimize-to-tray"}
	}
	cmd := exec.Command("obs", args...)
	if runtime.GOOS == "darwin" {
		cmd = exec.Command("open", append([]string{"-a", "OBS", "--args"}, args...)...)
	} else if _, err := exec.LookPath("obs"); err != nil {
		return false, errNoOBS
	}
	if err := cmd.Start(); err != nil {
		return false, errors.New("impossible de lancer OBS : ouvre-le à la main")
	}
	go func() { _ = cmd.Wait() }()
	return hidden, nil
}

// Montrer, cacher et fermer la fenêtre d'OBS : Windows seulement.
func obsWindow() string { return "" }

func showOBS(bool) error { return errors.New("disponible sous Windows seulement") }

func closeOBS() error { return errors.New("disponible sous Windows seulement") }
