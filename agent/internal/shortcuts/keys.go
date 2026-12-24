package shortcuts

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// Combo : une combinaison de touches, avec les codes de Windows.
type Combo struct {
	Mods uint32
	VK   uint32
}

// Valeurs de RegisterHotKey (winuser.h).
const (
	modAlt   = 0x1
	modCtrl  = 0x2
	modShift = 0x4
)

var named = map[string]uint32{
	"Space": 0x20, "PageUp": 0x21, "PageDown": 0x22, "End": 0x23, "Home": 0x24,
	"Left": 0x25, "Up": 0x26, "Right": 0x27, "Down": 0x28, "Insert": 0x2D, "Delete": 0x2E,
	"Pause": 0x13, "ScrollLock": 0x91,
	"NumMultiply": 0x6A, "NumAdd": 0x6B, "NumSubtract": 0x6D, "NumDecimal": 0x6E, "NumDivide": 0x6F,
}

// taken : ce que tout le monde utilise ailleurs. Hune garderait la touche pour lui,
// et « copier » ne marcherait plus nulle part.
var taken = map[string]bool{
	"Ctrl+A": true, "Ctrl+C": true, "Ctrl+V": true, "Ctrl+X": true, "Ctrl+Z": true, "Ctrl+Y": true, "Ctrl+S": true,
	"Ctrl+F": true, "Ctrl+P": true, "Ctrl+K": true, "Ctrl+N": true, "Ctrl+T": true, "Ctrl+W": true, "Ctrl+R": true,
	"Alt+F4": true, "Alt+Space": true, "Ctrl+Alt+Delete": true,
}

// ParseCombo lit « Ctrl+Shift+1 », tel que la page l'écrit : Ctrl, Alt, Shift dans cet ordre,
// puis une seule touche.
func ParseCombo(s string) (Combo, error) {
	var c Combo
	rest := s
	for _, m := range []struct {
		name string
		bit  uint32
	}{{"Ctrl+", modCtrl}, {"Alt+", modAlt}, {"Shift+", modShift}} {
		if after, ok := strings.CutPrefix(rest, m.name); ok {
			rest, c.Mods = after, c.Mods|m.bit
		}
	}
	alone := false // la touche peut servir sans Ctrl ni Alt
	switch {
	case named[rest] != 0:
		c.VK = named[rest]
		alone = strings.HasPrefix(rest, "Num") || rest == "Pause" || rest == "ScrollLock"
	case len(rest) == 1 && (rest[0] >= 'A' && rest[0] <= 'Z' || rest[0] >= '0' && rest[0] <= '9'):
		c.VK = uint32(rest[0])
	case len(rest) == 4 && strings.HasPrefix(rest, "Num") && rest[3] >= '0' && rest[3] <= '9':
		c.VK, alone = 0x60+uint32(rest[3]-'0'), true
	case strings.HasPrefix(rest, "F"):
		n, err := strconv.Atoi(rest[1:])
		if err != nil || n < 1 || n > 24 || rest != fmt.Sprintf("F%d", n) {
			return c, errors.New("cette touche ne peut pas servir de raccourci")
		}
		if n == 12 {
			return c, errors.New("F12 est réservée par Windows : choisis une autre touche")
		}
		c.VK, alone = 0x70+uint32(n-1), true
	default:
		return c, errors.New("cette touche ne peut pas servir de raccourci")
	}
	switch {
	case taken[s]:
		return c, errors.New("ce raccourci sert déjà partout dans Windows : choisis-en un autre")
	case !alone && c.Mods&(modCtrl|modAlt) == 0:
		return c, errors.New("ajoute Ctrl ou Alt, sinon tu ne pourrais plus écrire cette touche")
	case c.Mods == modCtrl|modAlt && (rest == "E" || len(rest) == 1 && rest[0] <= '9'):
		// AltGr = Ctrl + Alt : sur un clavier français, AltGr+à écrit « @ ».
		return c, errors.New("ces touches servent à écrire @, # ou € : ajoute Maj, ou choisis-en d’autres")
	case c.Mods&modShift != 0 && strings.HasPrefix(rest, "Num"):
		// Windows change la touche du pavé numérique quand Maj est enfoncée : elle n'arriverait jamais.
		return c, errors.New("le pavé numérique ne marche pas avec Maj : utilise Ctrl ou Alt")
	}
	return c, nil
}
