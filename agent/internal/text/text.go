// Package text met en forme les phrases montrées à l'utilisateur.
package text

import (
	"fmt"
	"strings"
)

// Agree accorde une phrase avec son nombre : « (s) » et « (x) » deviennent la marque du pluriel,
// ou disparaissent au singulier.
func Agree(n int, phrase string) string {
	s, x := "", ""
	if n > 1 {
		s, x = "s", "x"
	}
	return strings.NewReplacer("(s)", s, "(x)", x).Replace(phrase)
}

// Count écrit le nombre et accorde : Count(2, "%d port(s) ouvert(s)") donne « 2 ports ouverts ».
func Count(n int, format string) string { return Agree(n, fmt.Sprintf(format, n)) }
