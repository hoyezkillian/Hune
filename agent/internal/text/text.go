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

// Dec écrit un nombre avec une décimale, à la française : 5.9 → « 5,9 ».
func Dec(v float64) string { return strings.Replace(fmt.Sprintf("%.1f", v), ".", ",", 1) }

// Count écrit le nombre et accorde : Count(2, "%d port(s) ouvert(s)") donne « 2 ports ouverts ».
func Count(n int, format string) string { return Agree(n, fmt.Sprintf(format, n)) }
