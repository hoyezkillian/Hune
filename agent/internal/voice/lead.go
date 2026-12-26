package voice

import (
	_ "embed"
	"regexp"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Un mot seul (« oui », « non », « annule ») ne dit pas au modèle dans quelle langue on parle : « non »
// devient « hello ». Hune lui fait donc entendre « D'accord. » (ou « Okay. ») juste avant, puis retire
// ce mot de ce qui est écrit. Son : voix de synthèse Piper, faites avec les voix libres SIWIS (CC BY
// 4.0) et LJ Speech (domaine public).

//go:embed lead/fr.pcm
var leadFrench []byte

//go:embed lead/en.pcm
var leadEnglish []byte

var leadWords = regexp.MustCompile(`(?i)^\s*(?:d[’']accord|okay|ok)\s*[.,!?…]*\s*`)

// shortFrames : en dessous d'une seconde de voix, la phrase est trop courte pour se passer d'aide.
const shortFrames = 20

func withLead(samples []int16) []int16 {
	b := leadFrench
	if i18n.Lang() == i18n.English {
		b = leadEnglish
	}
	out := make([]int16, 0, len(b)/2+len(samples))
	for i := 0; i+1 < len(b); i += 2 {
		out = append(out, int16(uint16(b[i])|uint16(b[i+1])<<8))
	}
	return append(out, samples...)
}

// transcribe écrit ce qui est dit. short : à peine un mot ou deux.
func (m *Module) transcribe(samples []int16, hot string, short bool) (string, error) {
	if short {
		text, err := m.write(withLead(samples), hot)
		if err != nil {
			return "", err
		}
		if at := leadWords.FindStringIndex(text); at != nil {
			return clean(text[at[1]:]), nil
		}
	}
	text, err := m.write(samples, hot)
	return clean(text), err
}
