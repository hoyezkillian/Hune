//go:build !windows

package panel

import "errors"

const Supported = false

func spawn(string, string, Settings, func(event), func()) (process, error) {
	return nil, errors.New("le panneau s’affiche sur un PC Windows")
}

// RunWindow : la fenêtre n'existe que sous Windows.
func RunWindow() int { return 1 }
