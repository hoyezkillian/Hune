//go:build !windows

package autostart

// Sous Linux, c'est le service systemd (scripts/install-linux.sh) qui lance Hune au démarrage.
func newEntry() entry { return nil }
