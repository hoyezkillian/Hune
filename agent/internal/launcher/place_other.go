//go:build !windows

package launcher

// Hors Windows, le placement repose sur les options --start-maximized et --window-position.
func huneWindows() map[uintptr]bool             { return nil }
func arrange(map[uintptr]bool, placement)       {}
func screenCenter(w, h int) (x, y int, ok bool) { return 0, 0, false }

// ShowOpen : hors Windows, on ne sait pas retrouver la fenêtre déjà ouverte.
func ShowOpen() bool { return false }
