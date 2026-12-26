//go:build !windows && !hune_ear

package voice

// RunEar : le micro s'écoute seulement sous Windows.
func RunEar() int { return 2 }
