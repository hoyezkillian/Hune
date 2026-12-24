//go:build !windows

package shortcuts

// Les raccourcis clavier demandent Windows. Le Stream Deck, lui, passe par l'API.
func newKeyboard(func(Combo)) keyboard { return nil }
