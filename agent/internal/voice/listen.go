package voice

import (
	"context"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Hune écrit pendant que la personne parle : la phrase est déjà prête quand elle se tait. Il reste à
// savoir si elle a fini, en regardant le silence et ce qui est écrit.
const (
	pauseFrames = 4  // 200 ms de silence : écrire tout de suite, au cas où ce serait la fin
	doneFrames  = 14 // 700 ms : la phrase est finie
	waitFrames  = 34 // 1,7 s : même si elle semblait attendre une suite
	aheadFrames = 14 // au moins 700 ms entre deux écritures pendant qu'on parle
	sameFrames  = 40 // 2 s de « voix » sans un mot de plus : ce n'est que du bruit
)

// draft : ce qui est écrit, et jusqu'où le son a été lu.
type draft struct {
	text   string
	upTo   int
	voiced int // combien de voix il contient, pour savoir si la phrase avance encore
	took   time.Duration
	err    error
}

// heard : une écoute finie.
type heard struct {
	samples []int16
	text    string
	written bool // text couvre toute la phrase
	short   bool // un mot ou deux
	peak    float64
	voiceAt time.Time // le dernier moment où l'on a entendu une voix
}

// listen enregistre et écrit jusqu'au silence, au deuxième appui ou à la limite.
func (m *Module) listen(ctx context.Context, id int64, stop <-chan struct{}, device string, hot func() string, started func()) (h heard, err error) {
	in, err := m.open(device)
	if err != nil {
		return h, err
	}
	shut := sync.OnceFunc(in.Close)
	defer shut()
	started()
	lang := i18n.Lang()
	var e ear
	var last draft
	drafts := make(chan draft, 1)
	busy, askedAt, voiceUpTo, since := false, 0, 0, 0
	peak := 0.0
	ask := func() {
		busy, askedAt = true, e.frames
		part, voiced := h.samples, e.voiced
		go func() {
			start := time.Now()
			text, err := m.transcribe(part, hot(), voiced < shortFrames)
			drafts <- draft{text: text, upTo: len(part), voiced: voiced, took: time.Since(start), err: err}
		}()
	}
	take := func(d draft) {
		busy = false
		if d.text != last.text {
			since = d.voiced
			m.set(id, func() { m.st.Partial = d.text })
		}
		last = d
	}
	covered := func() bool { return !busy && last.err == nil && last.upTo > voiceUpTo+2*frameSize }
	// Le son d'un jeu peut passer pour une voix : la phrase est finie aussi quand elle ne change plus.
	same := func() bool { return last.voiced-since >= sameFrames && (last.text != "" || e.frames >= emptyFrames) }
	end := func(asked bool) (heard, error) {
		if err := e.verdict(asked); err != nil {
			return h, err
		}
		if busy && last.upTo <= voiceUpTo+2*frameSize { // l'écriture en cours est peut-être la bonne
			shut()
			m.set(id, func() { m.st.Phase, m.st.Level = writing, 0 })
			select {
			case d := <-drafts:
				take(d)
			case <-ctx.Done():
				return h, ctx.Err()
			}
		}
		h.text, h.written, h.short = last.text, covered() || same(), e.voiced < shortFrames
		return h, last.err
	}
	for n := 0; len(h.samples) < int(maxListen.Seconds())*rate; n++ {
		select {
		case <-ctx.Done():
			return h, ctx.Err()
		case <-stop:
			return end(true)
		case d := <-drafts:
			take(d)
			if d.err != nil {
				return h, d.err
			}
		default:
		}
		part, err := in.Read()
		if err != nil {
			return h, err
		}
		h.samples = append(h.samples, part...)
		e.hear(part)
		peak, h.peak = max(peak, e.level), max(h.peak, e.level)
		if e.speaking() {
			voiceUpTo, h.voiceAt = len(h.samples), time.Now()
		}
		if n%4 == 3 { // cinq fois par seconde suffisent pour l'œil
			level := loudness(peak)
			peak = 0
			m.set(id, func() { m.st.Level = level })
		}
		if e.voiced < needFrames {
			if e.frames >= emptyFrames {
				return end(false)
			}
			continue
		}
		switch {
		case covered() && last.text != "" && e.quiet >= doneFrames && !goesOn(last.text, lang), same():
			return end(false)
		case e.quiet >= waitFrames && (!covered() || last.text != "" || e.frames >= emptyFrames): // un simple bruit ne finit rien
			return end(false)
		case busy || covered():
		case e.quiet < pauseFrames && e.voiced < 10: // trop tôt : il devinerait n'importe quoi
		case e.quiet < pauseFrames:
			// Pendant qu'on parle : jamais plus du quart du temps, pour laisser le PC au jeu.
			if gap := max(aheadFrames, int(4*last.took/(50*time.Millisecond))); e.frames-askedAt >= gap {
				ask()
			}
		default:
			ask()
		}
	}
	return end(false)
}
