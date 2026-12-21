//go:build !windows

package editor

import "os/exec"

func hideWindow(*exec.Cmd) {}
