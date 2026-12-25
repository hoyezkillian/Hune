//go:build !windows

package console

// Attach : hors Windows, le terminal est toujours là.
func Attach(bool) bool { return true }

// Alert : le message est déjà dans le terminal.
func Alert(string, string) {}

// CanAsk : peut-on poser une question à l'écran ?
const CanAsk = false

// Ask : une question ne se pose que dans une boîte de dialogue Windows ; ailleurs, c'est non.
func Ask(string, string, Buttons) bool { return false }
