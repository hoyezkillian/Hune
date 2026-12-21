package editor

// Transitions entre les morceaux. Sans transition, les morceaux sont mis bout à bout
// (filtre concat). Avec, chaque morceau se fond dans le suivant : le filtre xfade mélange
// les images pendant `d` secondes, acrossfade fait de même pour le son. Les deux morceaux se
// chevauchent, donc le montage raccourcit de d secondes à chaque raccord.

import (
	"fmt"
	"strings"
)

// Transitions proposées → nom de l'effet dans le filtre xfade de ffmpeg.
var transitions = map[string]string{
	"fade":   "fade",       // fondu enchaîné
	"black":  "fadeblack",  // passage par le noir
	"white":  "fadewhite",  // flash blanc
	"slide":  "slideleft",  // l'image suivante pousse la précédente
	"wipe":   "wipeleft",   // balayage
	"zoom":   "zoomin",     // zoom dans l'image
	"circle": "circleopen", // cercle qui s'ouvre
	"pixel":  "pixelize",   // pixelisation
}

// ValidTransition : "" ou "none" = pas de transition.
func ValidTransition(t string) bool {
	_, ok := transitions[t]
	return ok || t == "" || t == "none"
}

// transitionDur : la durée réellement utilisée. Un morceau doit rester plus long que ses
// deux fondus (entrée et sortie), sinon on raccourcit la transition.
func (p ExportPlan) transitionDur() float64 {
	if transitions[p.Transition] == "" || len(p.Segments) < 2 {
		return 0
	}
	d := p.TransitionDur
	if d <= 0 {
		d = 0.6
	}
	for _, s := range p.Segments {
		d = min(d, (s.End-s.Start)/2.5)
	}
	return max(d, 0)
}

// edgeDur : durée du fondu au noir du début et de la fin (option FadeEdges).
func (p ExportPlan) edgeDur() float64 {
	if !p.FadeEdges {
		return 0
	}
	return min(0.6, p.Duration()/4)
}

// joinFilter assemble les morceaux [v0][a0]… en [cut] (image) et [cat] (son).
func (p ExportPlan) joinFilter(f *strings.Builder) {
	n := len(p.Segments)
	d := p.transitionDur()
	if d == 0 {
		for i := range n {
			fmt.Fprintf(f, "[v%d][a%d]", i, i)
		}
		fmt.Fprintf(f, "concat=n=%d:v=1:a=1[cut][cat]", n)
		return
	}
	effect := transitions[p.Transition]
	offsets := p.offsets()
	prevV, prevA := "[v0]", "[a0]"
	for k := 1; k < n; k++ {
		outV, outA := fmt.Sprintf("[xv%d]", k), fmt.Sprintf("[xa%d]", k)
		if k == n-1 {
			outV, outA = "[cut]", "[cat]"
		}
		// offset = moment du montage où commence le fondu vers le morceau k
		fmt.Fprintf(f, "%s[v%d]xfade=transition=%s:duration=%s:offset=%s%s;", prevV, k, effect, num(d), num(offsets[k]), outV)
		fmt.Fprintf(f, "%s[a%d]acrossfade=d=%s%s", prevA, k, num(d), outA)
		if k < n-1 {
			f.WriteString(";")
		}
		prevV, prevA = outV, outA
	}
}
