package voice

import (
	"errors"
	"math"
)

const (
	rate      = 16000 // Hz : ce qu'attend le modèle
	frameSize = rate / 20

	skipFrames  = 5   // 250 ms : le petit son de départ n'est pas une voix
	needFrames  = 3   // 150 ms de voix en tout : « no » est très court, un clic de souris encore plus
	emptyFrames = 160 // 8 s sans un mot : on arrête d'écouter

	minVoice = 0.006 // en dessous, même un micro très sensible n'entend que son souffle
	maxFloor = 0.05
)

// ear repère le début et la fin d'une phrase d'après la force du son. Il s'adapte au bruit de
// fond (ventilateur, son du jeu). La fin exacte se décide avec ce qui est écrit (listen.go).
type ear struct {
	frames, voiced, quiet int
	floor, level          float64
	heardAnything         bool // autre chose qu'un silence parfait
}

// hear écoute 50 ms de plus.
func (e *ear) hear(part []int16) {
	sum := 0.0
	for _, v := range part {
		if v > 1 || v < -1 {
			e.heardAnything = true
		}
		x := float64(v) / 32768
		sum += x * x
	}
	e.level = math.Sqrt(sum / float64(max(1, len(part))))
	e.frames++
	if e.frames <= skipFrames {
		return
	}
	switch {
	case e.floor == 0:
		e.floor = min(max(e.level, 0.0005), minVoice)
	case e.level < e.floor:
		e.floor = max(0.0005, e.floor*0.6+e.level*0.4)
	default:
		e.floor = min(maxFloor, e.floor*1.015) // le bruit de fond peut monter, lentement
	}
	if e.level > max(minVoice, e.floor*2.5) {
		e.voiced++
		e.quiet = 0
	} else {
		e.quiet++
	}
}

// speaking : on entend une voix en ce moment.
func (e *ear) speaking() bool { return e.voiced > 0 && e.quiet == 0 }

// verdict : y a-t-il quelque chose à écrire ? Quand la personne dit elle-même que c'est fini,
// une voix trop faible pour l'oreille est quand même écrite.
func (e *ear) verdict(asked bool) error {
	switch {
	case !e.heardAnything && e.frames > skipFrames:
		return errors.New("Ton micro n’envoie aucun son. Vérifie qu’il n’est pas coupé, et que Windows autorise les applis à s’en servir.")
	case e.voiced >= needFrames || asked && e.frames > 2*skipFrames:
		return nil
	}
	return errors.New("Je n’ai rien entendu. Vérifie que c’est le bon micro dans Réglages, Intelligence artificielle.")
}

// loudness ramène la force du son entre 0 et 1, comme l'oreille la sent.
func loudness(rms float64) float64 {
	if rms <= 0 {
		return 0
	}
	return min(1, max(0, (20*math.Log10(rms)+50)/40)) // de -50 à -10 décibels
}

// clipped : le micro est si fort que le son touche son maximum, plus de quelques fois.
func clipped(samples []int16) bool {
	n := 0
	for _, v := range samples {
		if v >= math.MaxInt16-8 || v <= math.MinInt16+8 {
			n++
		}
	}
	return n > rate/100
}
