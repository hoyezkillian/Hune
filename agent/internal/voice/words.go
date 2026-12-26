package voice

import (
	"bytes"
	"encoding/binary"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// expected : les mots que l'on dit à Hune. Le modèle les préfère à ceux qui sonnent pareil : sans eux,
// « mets un fond bleu » devient « mais un fond bleu ».
var expected = map[string][]string{
	i18n.French: {"Mets", "Mets un fond", "Mets le", "Mets la", "Ouvre", "Ferme", "Baisse", "Monte le son", "Coupe", "Range tout", "Annule", "Éteins", "Oui", "Oui vas-y", "Non",
		"Prépare mon live", "Lance le live", "Arrête le live", "le live", "la scène", "mode jeu", "mon PC", "le PC", "rame", "Nettoie mon PC", "Agrandis",
		"Baisse Spotify", "Ouvre Spotify", "Mets Discord", "Spotify", "Discord", "Chrome", "Steam", "OBS", "Twitch", "YouTube", "TikTok", "Brave", "Hune", "Pause"},
	i18n.English: {"Open", "Close", "Turn down", "Turn up", "Mute my mic", "Tidy everything up", "Cancel", "Yes", "Yes go ahead", "No", "my stream", "Start the stream", "Stop the stream",
		"the scene", "my PC", "Spotify", "Discord", "Chrome", "Steam", "OBS", "Twitch", "YouTube", "TikTok", "Brave", "Hune", "Pause"},
}

// unfinished : après ces mots, une phrase n'est pas finie. Hune attend alors plus longtemps.
var unfinished = map[string][]string{
	i18n.French: strings.Fields("et puis ensuite alors euh heu hum ou mais le la les l un une des du de d au aux à a avec sans sur sous dans pour par en que qu qui quand si mon ma mes ton ta tes titre appelle nomme " +
		"mets met ouvre ferme lance cherche note rappelle moi baisse monte coupe montre passe change prépare"),
	i18n.English: strings.Fields("and then or but the a an of to with without on in for by at from my your when if that called titled um uh open close start search note remind me turn mute show switch change set"),
}

// goesOn : la phrase attend visiblement une suite.
func goesOn(text, lang string) bool {
	text = strings.TrimSpace(text)
	if strings.HasSuffix(text, ",") || strings.HasSuffix(text, ":") {
		return true
	}
	words := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) })
	return len(words) > 0 && slices.Contains(unfinished[lang], words[len(words)-1])
}

const maxNames = 60

// hotWords réunit les mots attendus et les noms du moment (scènes, applis ouvertes).
func hotWords(lang string, names []string) string {
	out := slices.Clone(expected[lang])
	for _, n := range names {
		// « / », « : », « # » et « @ » ont un sens pour le moteur.
		n = strings.Join(strings.Fields(strings.Map(func(r rune) rune {
			if unicode.Is(unicode.Latin, r) || unicode.IsDigit(r) || r == '\'' || r == '-' || r == '.' {
				return r
			}
			return ' '
		}, n)), " ")
		if l := utf8.RuneCountInString(n); l < 3 || l > 40 || slices.Contains(out, n) {
			continue
		}
		if out = append(out, n); len(out) >= len(expected[lang])+maxNames {
			break
		}
	}
	return strings.Join(out, "/")
}

var foreign = regexp.MustCompile(`[^\P{L}\p{Latin}]`) // un mot en cyrillique ou en grec : rien n'a été compris

func clean(said string) string {
	text := strings.Join(strings.Fields(said), " ")
	if foreign.MatchString(text) || strings.Trim(text, " .,;:!?…-\"'«»") == "" {
		return ""
	}
	if r := []rune(text); len(r) > 600 {
		text = string(r[:600])
	}
	return text
}

// wav range le son dans un fichier .wav, 16 kHz mono.
func wav(samples []int16) []byte {
	var b bytes.Buffer
	size := uint32(len(samples) * 2)
	b.WriteString("RIFF")
	_ = binary.Write(&b, binary.LittleEndian, 36+size)
	b.WriteString("WAVEfmt ")
	_ = binary.Write(&b, binary.LittleEndian, []uint32{16, 1 | 1<<16, rate, rate * 2, 2 | 16<<16})
	b.WriteString("data")
	_ = binary.Write(&b, binary.LittleEndian, size)
	_ = binary.Write(&b, binary.LittleEndian, samples)
	return b.Bytes()
}
