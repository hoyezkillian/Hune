//go:build !windows

package shortcuts

import "errors"

func deckApp() bool           { return false }
func openPlugin(string) error { return errors.New("Windows seulement") }
