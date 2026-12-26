//go:build !windows

package voice

import "os/exec"

// openMic : le micro s'écoute seulement sous Windows.
var openMic func(device string) (mic, error)

func listMics() []string { return nil }
func playTone(bool)      {}
func quiet(*exec.Cmd)    {}
