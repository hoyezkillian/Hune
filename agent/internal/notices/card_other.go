//go:build !windows

package notices

// Supported : les notifications hors de la page n'existent que sous Windows.
const Supported = false

func showCard(string, string, bool) {}
func fullScreen() bool              { return false }
