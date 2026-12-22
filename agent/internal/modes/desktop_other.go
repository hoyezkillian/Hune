//go:build !windows

package modes

// Ailleurs que sous Windows (serveur Debian…), pas de bureau à piloter : la page l'explique.
func newDesktop(func(string) error) desktop { return nil }
