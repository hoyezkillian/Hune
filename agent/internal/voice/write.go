package voice

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Files : le programme whisper-cli, son modèle, et celui qui reconnaît une voix d'un bruit.
// Les modèles sont donnés par rapport à Dir, d'où whisper-cli est lancé : sous Windows, il ne
// sait pas ouvrir un chemin qui contient un accent.
type Files struct{ Dir, CLI, Model, VAD string }

const maxNames = 260 // en lettres : Whisper ne lit que les 224 derniers bouts de mots

func prompt(lang string, names []string) string {
	var b strings.Builder
	size := 0
	for _, n := range names {
		n = strings.Join(strings.Fields(n), " ")
		l := utf8.RuneCountInString(n)
		if l < 2 || l > 40 || size+l > maxNames {
			continue
		}
		if size > 0 {
			b.WriteString(", ")
		}
		b.WriteString(n)
		size += l + 2
	}
	if size > 0 {
		b.WriteString(". ")
	}
	return b.String() + examples[lang]
}

// args : la commande de whisper-cli, une option par ligne d'un fichier. Passer par un fichier
// garde les accents, que la ligne de commande de Windows abîmerait.
func args(f Files, lang, wav, prompt string, seconds float64) []string {
	context := "768" // la moitié de ce que Whisper lit d'habitude (15 s) : deux fois plus rapide
	if seconds > 14 {
		context = "0"
	}
	threads := max(1, min(4, runtime.NumCPU()/2)) // laisser de la place au jeu
	return []string{"-m", f.Model, "--vad", "-vm", f.VAD, "-f", wav, "-l", lang, "-t", strconv.Itoa(threads), "-ac", context,
		"-nt", "-np", "-sns", "--prompt", prompt}
}

func (m *Module) transcribe(ctx context.Context, samples []int16, model string) (string, error) {
	f, ok := m.deps.Whisper(model)
	if !ok {
		return "", errors.New("active d’abord le micro dans Réglages, Intelligence artificielle")
	}
	work, err := os.MkdirTemp(f.Dir, "voice-")
	if err != nil {
		return "", errors.New("impossible d’enregistrer")
	}
	defer os.RemoveAll(work) // la voix ne reste jamais sur le disque
	rel := filepath.Base(work)
	if err := os.WriteFile(filepath.Join(work, "voice.wav"), wav(samples), 0o600); err != nil {
		return "", errors.New("impossible d’enregistrer")
	}
	var names []string
	if m.deps.Names != nil {
		nctx, cancel := context.WithTimeout(ctx, 700*time.Millisecond)
		names = m.deps.Names(nctx)
		cancel()
	}
	lang := i18n.Lang()
	list := args(f, lang, filepath.Join(rel, "voice.wav"), prompt(lang, names), float64(len(samples))/rate)
	if err := os.WriteFile(filepath.Join(work, "args.txt"), []byte(strings.Join(list, "\n")), 0o600); err != nil {
		return "", errors.New("impossible d’enregistrer")
	}
	cmd := exec.CommandContext(ctx, f.CLI, "@"+filepath.Join(rel, "args.txt"))
	cmd.Dir = f.Dir
	quiet(cmd)
	var said, complaint bytes.Buffer
	cmd.Stdout, cmd.Stderr = &said, &complaint
	if err := cmd.Run(); err != nil {
		if ctx.Err() == nil {
			log.Printf("whisper : %v %s", err, strings.TrimSpace(complaint.String()))
		}
		return "", errors.New("Hune n’a pas réussi à écrire ta phrase. Réessaie.")
	}
	return clean(said.String()), nil
}

var (
	noise = regexp.MustCompile(`\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]`) // [Musique], (rires)…
	// invented : ce que Whisper « entend » parfois dans un bruit, appris dans des sous-titres.
	invented = regexp.MustCompile(`(?i)sous-titr|amara\.org|merci d.avoir regardé|thanks for watching|abonnez-vous`)
)

func clean(said string) string {
	text := strings.Join(strings.Fields(noise.ReplaceAllString(said, " ")), " ")
	if invented.MatchString(text) || strings.Trim(text, " .,;:!?…-\"'«»") == "" {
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
