package clips

// Repérage des moments forts : on compare chaque passage de 20 s à l'ambiance des minutes
// autour. Un petit chat qui passe de 0 à 5 personnes compte autant qu'un gros qui triple.
// Logique pure, testée dans clips_test.go.

import (
	"math"
	"slices"
	"strconv"
	"time"
)

const (
	bucketSec   = 5  // une tranche de comptes = 5 s
	winBuckets  = 4  // un passage = 20 s
	aroundWin   = 60 // ambiance : 5 min de chaque côté
	nearWin     = 12 // sans la minute autour du passage lui-même
	minScore    = 3.0
	minRatio    = 2.0
	minVoices   = 3   // personnes différentes ; 2 suffisent si quelqu'un a demandé un clip
	repeatCost  = 4   // les messages suivants d'une même personne comptent pour un quart
	clipWeight  = 2   // quelqu'un écrit « clip ! » : fort indice
	skipStart   = 120 // l'accueil du début de live n'est pas un moment fort
	minGap      = 75  // secondes entre deux clips
	maxClips    = 6
	leadSec     = 25 // l'action a lieu avant la réaction (délai du live + temps d'écrire)
	delaySec    = 5
	minClipSec  = 25
	maxClipSec  = 60 // durée d'un Short classique
	moodPercent = 0.3
)

// counts : ce qu'on retient d'une tranche de 5 s. voices = messages de personnes
// qui n'avaient pas encore parlé dans les 20 dernières secondes.
type counts struct {
	Messages, Voices, Laugh, Hype, Surprise, Clip int
}

func (c counts) heat() float64 {
	return float64(c.Voices) + float64(c.Messages-c.Voices)/repeatCost + float64(c.Clip)*clipWeight
}

func (c *counts) add(o counts) {
	c.Messages += o.Messages
	c.Voices += o.Voices
	c.Laugh += o.Laugh
	c.Hype += o.Hype
	c.Surprise += o.Surprise
	c.Clip += o.Clip
}

// Clip : un passage proposé, en secondes de la vidéo.
type Clip struct {
	ID       string  `json:"id"`
	Start    float64 `json:"start"`
	End      float64 `json:"end"`
	Peak     float64 `json:"peak"`     // moment où le chat s'emballe
	Kind     string  `json:"kind"`     // "clip", "laugh", "hype", "surprise", "busy"
	Messages int     `json:"messages"` // en 20 s
	Ratio    float64 `json:"ratio"`    // fois plus animé que d'habitude (0 : chat silencieux autour)
	score    float64
}

// detect cherche les moments forts d'une vidéo commencée à start et longue de duration secondes.
// b : les comptes, rangés par heure Unix de début de tranche.
func detect(b map[int64]counts, start time.Time, duration int) []Clip {
	first := start.Unix() / bucketSec * bucketSec
	n := duration / bucketSec
	if n < winBuckets*2 {
		return nil
	}
	heat := make([]float64, n)
	for i := range heat {
		heat[i] = b[first+int64(i)*bucketSec].heat()
	}
	// sum[i] : total des i premières tranches, pour additionner n'importe quel passage d'un coup
	sum := make([]float64, n+1)
	for i, h := range heat {
		sum[i+1] = sum[i] + h
	}
	span := func(a, z int) (float64, int) {
		a, z = max(a, 0), min(z, n)
		if z <= a {
			return 0, 0
		}
		return sum[z] - sum[a], z - a
	}

	var found []Clip
	for i := skipStart / bucketSec; i+winBuckets <= n; i++ {
		x, _ := span(i, i+winBuckets)
		if x < minVoices {
			continue
		}
		before, nb := span(i-aroundWin, i-nearWin)
		after, na := span(i+winBuckets+nearWin, i+winBuckets+aroundWin)
		base := 0.0
		if nb+na > 0 {
			base = (before + after) / float64(nb+na) * winBuckets
		}
		score := (x - base) / math.Sqrt(base+1)
		if x < base*minRatio {
			continue
		}
		var c counts
		for k := i; k < i+winBuckets; k++ {
			c.add(b[first+int64(k)*bucketSec])
		}
		asked := c.Clip > 0 && c.Voices >= 2
		if !asked && (c.Voices < minVoices || score < minScore) {
			continue
		}
		cl := Clip{ID: strconv.FormatInt(first+int64(i)*bucketSec, 10), Peak: float64(i * bucketSec), Kind: kindOf(c), Messages: c.Messages, score: score}
		if base >= 0.5 {
			cl.Ratio = math.Round(x / base)
		}
		cl.Start, cl.End = bounds(heat, i, base/winBuckets, float64(duration))
		found = append(found, cl)
	}

	// Les plus forts d'abord, sans deux clips du même moment.
	slices.SortStableFunc(found, func(a, z Clip) int {
		switch {
		case a.score > z.score:
			return -1
		case a.score < z.score:
			return 1
		}
		return 0
	})
	out := []Clip{}
	for _, c := range found {
		if len(out) == maxClips {
			break
		}
		if !slices.ContainsFunc(out, func(o Clip) bool { return math.Abs(o.Peak-c.Peak) < minGap }) {
			out = append(out, c)
		}
	}
	return out
}

// bounds : du moment qui a fait réagir jusqu'à la fin de l'emballement.
func bounds(heat []float64, i int, calm, duration float64) (float64, float64) {
	busy := func(k int) bool { return k >= 0 && k < len(heat) && heat[k] > calm*1.5+0.5 }
	a, z := i, i+winBuckets
	for !busy(a) && a < z-1 { // le passage commence au premier message, pas dans le silence d'avant
		a++
	}
	for k := 0; k < winBuckets && busy(a-1); k++ {
		a--
	}
	for k := 0; k < winBuckets && busy(z); k++ {
		z++
	}
	start := max(0, float64(a*bucketSec-leadSec))
	end := min(float64(z*bucketSec-delaySec), start+maxClipSec)
	end = min(max(end, start+minClipSec), duration)
	return start, end
}

func kindOf(c counts) string {
	if c.Clip > 0 {
		return "clip"
	}
	kind, best := "busy", int(math.Ceil(float64(c.Messages)*moodPercent))
	for _, k := range []struct {
		name string
		n    int
	}{{"laugh", c.Laugh}, {"hype", c.Hype}, {"surprise", c.Surprise}} {
		if k.n >= best && k.n > 0 {
			kind, best = k.name, k.n+1
		}
	}
	return kind
}
