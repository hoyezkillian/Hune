//go:build !windows

package live

import (
	"errors"
	"os/exec"
	"runtime"
)

func launchOBS() error {
	cmd := exec.Command("obs")
	if runtime.GOOS == "darwin" {
		cmd = exec.Command("open", "-a", "OBS")
	} else if _, err := exec.LookPath("obs"); err != nil {
		return errNoOBS
	}
	if err := cmd.Start(); err != nil {
		return errors.New("impossible de lancer OBS : ouvre-le à la main")
	}
	go func() { _ = cmd.Wait() }()
	return nil
}
