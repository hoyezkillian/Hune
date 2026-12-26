//go:build windows || hune_ear

package voice

// Le programme qui écrit ce qu'il entend : `hune -ear`, lancé par engine.go. Il vit à part pour deux
// raisons : une erreur dans la bibliothèque ne ferme pas Hune, et ses 700 Mo de mémoire sont rendus
// dès qu'on ne parle plus.
//
// La bibliothèque est sherpa-onnx (Apache 2.0), appelée directement, sans cgo (purego). Les structures
// ci-dessous copient celles de son fichier c-api.h, version 2.0.4 : elles changent d'une version à
// l'autre, d'où la version fixe dans install.go.

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"unicode/utf8"
	"unsafe"

	"github.com/ebitengine/purego"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

type cstr = *byte

type modelConfig struct {
	Encoder, Decoder, Joiner cstr // transducer
	_                        cstr // paraformer
	_                        cstr // nemo_ctc
	_                        struct {
		_ [4]cstr
		_ [3]int32
	} // whisper
	_                      cstr // tdnn
	Tokens                 cstr
	Threads, Debug         int32
	Provider, Type         cstr
	ModelingUnit, BpeVocab cstr
	_                      cstr // telespeech_ctc
	_                      struct {
		_ [2]cstr
		_ int32
	} // sense_voice
	_ [5]cstr // moonshine
	_ [2]cstr // fire_red_asr
	_ cstr    // dolphin
	_ cstr    // zipformer_ctc
	_ struct {
		_ [4]cstr
		_ int32
	} // canary
	_ [3]cstr // wenet_ctc, omnilingual, medasr
	_ struct {
		_ [6]cstr
		_ int32
		_ [2]float32
		_ int32
		_ cstr
		_ int32
		_ cstr
	} // funasr_nano
	_ cstr // fire_red_asr_ctc
	_ struct {
		_ [4]cstr
		_ [2]int32
		_ [2]float32
		_ int32
		_ cstr
	} // qwen3_asr
	_ struct {
		_ [3]cstr
		_ [2]int32
	} // cohere_transcribe
	_ cstr // w2v_bert_ctc
	_ cstr // kaldi
}

type recognizerConfig struct {
	Rate, Features int32
	Model          modelConfig
	_              struct {
		_ cstr
		_ float32
	} // lm_config
	Method       cstr
	Paths        int32
	HotFile      cstr
	HotScore     float32
	_            [2]cstr // rule_fsts, rule_fars
	BlankPenalty float32
	_            [3]cstr // hr
	_            struct {
		_ cstr
		_ int32
	} // ctc_fst_decoder_config
}

type recognizer struct {
	handle  unsafe.Pointer
	stream  func(r unsafe.Pointer, hot string) unsafe.Pointer
	plain   func(r unsafe.Pointer) unsafe.Pointer
	accept  func(s unsafe.Pointer, rate int32, samples *float32, n int32)
	decode  func(r, s unsafe.Pointer)
	result  func(s unsafe.Pointer) *cstr // le texte est le premier champ
	release func(res *cstr)
	destroy func(s unsafe.Pointer)
}

// hotScore : à quel point les noms donnés sont préférés. Mesuré sur 144 phrases : en dessous de 2,
// « mets » devient « mais » ; au-delà de 3, rien de mieux.
const hotScore = 2.5

func load(dir string) (*recognizer, error) {
	lib, err := openLibrary(dir)
	if err != nil {
		return nil, err
	}
	var r recognizer
	var create func(*recognizerConfig) unsafe.Pointer
	purego.RegisterLibFunc(&create, lib, "SherpaOnnxCreateOfflineRecognizer")
	purego.RegisterLibFunc(&r.stream, lib, "SherpaOnnxCreateOfflineStreamWithHotwords")
	purego.RegisterLibFunc(&r.plain, lib, "SherpaOnnxCreateOfflineStream")
	purego.RegisterLibFunc(&r.accept, lib, "SherpaOnnxAcceptWaveformOffline")
	purego.RegisterLibFunc(&r.decode, lib, "SherpaOnnxDecodeOfflineStream")
	purego.RegisterLibFunc(&r.result, lib, "SherpaOnnxGetOfflineStreamResult")
	purego.RegisterLibFunc(&r.release, lib, "SherpaOnnxDestroyOfflineRecognizerResult")
	purego.RegisterLibFunc(&r.destroy, lib, "SherpaOnnxDestroyOfflineStream")

	var pin runtime.Pinner
	defer pin.Unpin()
	c := func(s string) cstr {
		b := append([]byte(s), 0)
		pin.Pin(&b[0])
		return &b[0]
	}
	// Des noms courts, lus depuis dir : pas de chemin avec un accent à faire comprendre.
	if err := os.Chdir(dir); err != nil {
		return nil, err
	}
	if err := writeVocab("tokens.txt", ownVocab); err != nil {
		return nil, err
	}
	cfg := &recognizerConfig{Rate: rate, Features: 80, Method: c("modified_beam_search"), Paths: 4, HotScore: hotScore,
		Model: modelConfig{Encoder: c("encoder.int8.onnx"), Decoder: c("decoder.int8.onnx"), Joiner: c("joiner.int8.onnx"), Tokens: c("tokens.txt"),
			Threads: int32(max(1, min(3, runtime.NumCPU()/2))), Provider: c("cpu"), Type: c("nemo_transducer"), ModelingUnit: c("bpe"), BpeVocab: c(ownVocab)}}
	pin.Pin(cfg)
	if r.handle = create(cfg); r.handle == nil {
		return nil, errors.New("le modèle ne s'ouvre pas")
	}
	return &r, nil
}

// ownVocab dit au moteur comment couper en syllabes les mots attendus. Celui fourni avec le modèle les coupe
// autrement que lui (« Mets » en « M » et « ets »), et ils ne servent alors à rien : avec des notes
// égales, le découpage le plus court gagne, et les mots attendus sont reconnus.
const ownVocab = "hune.vocab"

func writeVocab(tokens, dest string) error {
	b, err := os.ReadFile(tokens)
	if err != nil {
		return err
	}
	var out strings.Builder
	for line := range strings.Lines(string(b)) {
		line = strings.TrimRight(line, "\r\n")
		i := strings.LastIndexByte(line, ' ')
		if i <= 0 {
			continue
		}
		note := "-3"
		if utf8.RuneCountInString(line[:i]) == 1 {
			note = "-4"
		}
		out.WriteString(line[:i] + "\t" + note + "\n")
	}
	return safefile.Write(dest, []byte(out.String()), 0o600)
}

func (r *recognizer) write(samples []int16, hot string) string {
	if len(samples) == 0 {
		return ""
	}
	var s unsafe.Pointer
	if hot != "" {
		s = r.stream(r.handle, hot)
	}
	if s == nil {
		s = r.plain(r.handle)
	}
	defer r.destroy(s)
	f := make([]float32, len(samples))
	for i, v := range samples {
		f[i] = float32(v) / 32768
	}
	r.accept(s, rate, &f[0], int32(len(f)))
	r.decode(r.handle, s)
	res := r.result(s)
	if res == nil {
		return ""
	}
	defer r.release(res)
	return goString(*res)
}

func goString(p cstr) string {
	if p == nil {
		return ""
	}
	n := 0
	for *(*byte)(unsafe.Add(unsafe.Pointer(p), n)) != 0 {
		n++
	}
	return strings.Clone(unsafe.String(p, n))
}

// RunEar est le programme à part. Entrée : le dossier du modèle sur une ligne, puis des demandes (une
// ligne JSON, puis le son). Sortie : une ligne JSON par réponse. Il s'arrête quand son entrée se ferme.
func RunEar() int {
	in := bufio.NewReaderSize(os.Stdin, 1<<16)
	out := json.NewEncoder(os.Stdout)
	dir, err := in.ReadString('\n')
	if err != nil {
		return 2
	}
	r, err := load(filepath.Clean(strings.TrimRight(dir, "\r\n")))
	if err != nil {
		_ = out.Encode(reply{Error: err.Error()})
		return 1
	}
	_ = out.Encode(reply{})
	for {
		line, err := in.ReadBytes('\n')
		if err != nil {
			return 0
		}
		var q request
		if err := json.Unmarshal(line, &q); err != nil || q.Samples < 0 || q.Samples > maxSamples {
			fmt.Fprintln(os.Stderr, "demande illisible")
			return 2
		}
		raw := make([]byte, q.Samples*2)
		if _, err := io.ReadFull(in, raw); err != nil {
			return 0
		}
		samples := make([]int16, q.Samples)
		for i := range samples {
			samples[i] = int16(binary.LittleEndian.Uint16(raw[2*i:]))
		}
		if err := out.Encode(reply{Text: r.write(samples, q.Hot)}); err != nil {
			return 0
		}
	}
}
