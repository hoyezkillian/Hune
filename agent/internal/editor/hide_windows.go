//go:build windows

package editor

import (
	"os/exec"
	"syscall"
)

// hideWindow : pas de fenêtre noire de console pour yt-dlp et ffmpeg.
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000} // CREATE_NO_WINDOW
}
