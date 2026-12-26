// Package i18n met en anglais ce que l'agent écrit. Le code reste en français : le catalogue
// (en.go) donne l'anglais de chaque phrase, et la traduction se fait à la sortie : réponses JSON
// (package httpx), Discord, téléphone, icône près de l'horloge, fenêtre de lancement.
// Avantage : changer de langue traduit aussi l'historique déjà enregistré en français.
//
// Une phrase absente du catalogue sort en français ; un test (cmd/hune) refuse l'oubli.
package i18n

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"unicode"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

const (
	French  = "fr"
	English = "en"
)

var english atomic.Bool

// Lang : la langue choisie, "fr" ou "en".
func Lang() string {
	if english.Load() {
		return English
	}
	return French
}

func Set(lang string) { english.Store(lang == English) }

const fileName = "language.json"

type settings struct {
	Language string `json:"language"`
}

// Load lit la langue choisie dans dir ; sans choix, celle de Windows (français si inconnue).
func Load(dir string) {
	var s settings
	b, err := os.ReadFile(filepath.Join(dir, fileName))
	if err != nil || json.Unmarshal(b, &s) != nil || !known(s.Language) {
		s.Language = fromSystem(systemLanguage())
	}
	Set(s.Language)
}

func known(lang string) bool { return lang == French || lang == English }

// fromSystem : « en-US » → anglais, « fr-FR » → français. Une autre langue lira plutôt l'anglais.
func fromSystem(tag string) string {
	tag = strings.ToLower(tag)
	if tag == "" || tag == "c" || strings.HasPrefix(tag, "c.") || tag == "posix" || strings.HasPrefix(tag, "fr") {
		return French
	}
	return English
}

// Module : GET et PUT /api/language.
type Module struct{ Dir string }

func (m Module) Routes(add func(string, http.HandlerFunc)) {
	reply := func(w http.ResponseWriter) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(settings{Lang()})
	}
	add("GET /api/language", func(w http.ResponseWriter, r *http.Request) { reply(w) })
	add("PUT /api/language", func(w http.ResponseWriter, r *http.Request) {
		var in settings
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 256)).Decode(&in) != nil || !known(in.Language) {
			http.Error(w, `{"error":"language must be fr or en"}`, http.StatusBadRequest)
			return
		}
		b, _ := json.Marshal(in)
		if err := safefile.Write(filepath.Join(m.Dir, fileName), b, 0o600); err != nil {
			http.Error(w, `{"error":"language not saved"}`, http.StatusInternalServerError)
			return
		}
		Set(in.Language)
		reply(w)
	})
}

// ── Traduire ──

// pattern : une phrase à trous, « Disque {0} plein ».
type pattern struct {
	re   *regexp.Regexp
	word string // le plus long morceau fixe : sans lui, inutile d'essayer
	en   string
	open bool // commence par un trou : sa majuscule est celle de l'anglais
}

var catalogue = sync.OnceValues(func() (map[string]string, []pattern) {
	exact := make(map[string]string, len(en))
	var patterns []pattern
	for fr, to := range en {
		fr = normalize(fr)
		if !strings.Contains(fr, "{0}") {
			exact[fr] = to
			continue
		}
		parts := hole.Split(fr, -1)
		first := parts[0]
		for i, p := range parts {
			parts[i] = strings.NewReplacer(`\(s\)`, "s?", `\(x\)`, "x?").Replace(regexp.QuoteMeta(p))
		}
		if r, n := utf8.DecodeRuneInString(first); unicode.IsLetter(r) {
			parts[0] = "[" + string(unicode.ToUpper(r)) + string(r) + "]" + parts[0][n:]
		}
		word := ""
		for _, p := range hole.Split(strings.NewReplacer("(s)", "{0}", "(x)", "{0}").Replace(fr), -1) {
			if len(p) > len(word) {
				word = p
			}
		}
		patterns = append(patterns, pattern{regexp.MustCompile(`(?s)^` + strings.Join(parts, `(.+?)`) + `[.]?$`), strings.ToLower(word), to, first == ""})
	}
	// La phrase la plus précise d'abord.
	slices.SortFunc(patterns, func(a, b pattern) int {
		if d := len(b.re.String()) - len(a.re.String()); d != 0 {
			return d
		}
		return strings.Compare(a.re.String(), b.re.String())
	})
	return exact, patterns
})

var hole = regexp.MustCompile(`\{\d\}`)

var plain = strings.NewReplacer("’", "'", "\u00a0", " ", "\u202f", " ")

// normalize : apostrophes et espaces insécables ne comptent pas, ni la majuscule du début.
func normalize(s string) string {
	s = plain.Replace(s)
	r, n := utf8.DecodeRuneInString(s)
	return string(unicode.ToLower(r)) + s[n:]
}

var cache sync.Map // phrase française → anglaise ; vidée quand elle grossit
var cached atomic.Int32

// T traduit un texte fait par Hune, seul ou en plusieurs phrases. En français, il ne change rien.
func T(s string) string {
	if !english.Load() || s == "" {
		return s
	}
	if v, ok := cache.Load(s); ok {
		return v.(string)
	}
	core := strings.TrimSpace(s)
	at := strings.Index(s, core)
	out := s[:at] + parts(core) + s[at+len(core):]
	if cached.Add(1) > 5000 {
		cache.Clear()
		cached.Store(0)
	}
	cache.Store(s, out)
	return out
}

// whole traduit une phrase entière, si le catalogue la connaît.
func whole(s string) (string, bool) {
	exact, patterns := catalogue()
	key := normalize(s)
	for _, end := range []string{"", ".", " …", "…"} { // « annulé » sert aussi pour « Annulé. »
		k, ok := strings.CutSuffix(key, end)
		if !ok {
			continue
		}
		if to, ok := exact[k]; ok {
			return sameCase(s, to) + strings.TrimSpace(end), true
		}
	}
	text := plain.Replace(s)
	low := strings.ToLower(text)
	for _, p := range patterns {
		if !strings.Contains(low, p.word) {
			continue
		}
		m := p.re.FindStringSubmatch(text)
		if m == nil {
			continue
		}
		to := fill(p.en, m[1:])
		if strings.HasSuffix(text, ".") && !strings.HasSuffix(to, ".") {
			to += "."
		}
		if p.open {
			return to, true
		}
		return sameCase(s, to), true
	}
	return "", false
}

// fill remplit les trous et accorde les « (s) » de l'anglais avec le premier nombre.
func fill(to string, values []string) string {
	many := true
	for _, v := range values {
		if n, err := strconv.ParseFloat(strings.Replace(v, ",", ".", 1), 64); err == nil {
			many = n != 1
			break
		}
	}
	s := ""
	if many {
		s = "s"
	}
	to = strings.ReplaceAll(to, "(s)", s)
	return hole.ReplaceAllStringFunc(to, func(h string) string {
		i := int(h[1] - '0')
		if i >= len(values) {
			return ""
		}
		return parts(values[i])
	})
}

var separators = regexp.MustCompile(`\n+| · | : |[.!?…] `)
var frenchNumber = regexp.MustCompile(`(\d),(\d)`)
var frenchUnit = regexp.MustCompile(`(\d) (Go|Mo|Ko|To|o|%|j)\b`)
var percent = regexp.MustCompile(`(\d) %`)
var units = map[string]string{"Go": " GB", "Mo": " MB", "Ko": " KB", "To": " TB", "o": " B", "j": " d"}

// parts traduit le texte entier, sinon ligne par ligne et phrase par phrase.
func parts(s string) string {
	if to, ok := whole(s); ok {
		return to
	}
	// Le plus long début connu : deux phrases vont parfois ensemble.
	cuts := separators.FindAllStringIndex(s, -1)
	for i := len(cuts) - 1; i >= 0; i-- {
		at := cuts[i][0]
		if c := s[at]; c == '.' || c == '!' || c == '?' {
			at++ // le point fait partie de la phrase
		} else if strings.HasPrefix(s[at:], "…") {
			at += len("…")
		}
		if to, ok := whole(s[:at]); ok {
			return to + colon(s[at:cuts[i][1]]) + parts(s[cuts[i][1]:])
		}
	}
	if len(cuts) > 0 { // début inconnu (un nom, un titre) : on passe à la suite
		return figures(s[:cuts[0][0]]) + colon(s[cuts[0][0]:cuts[0][1]]) + parts(s[cuts[0][1]:])
	}
	return figures(s)
}

// colon : pas d'espace avant les deux-points en anglais.
func colon(sep string) string {
	if sep == " : " {
		return ": "
	}
	return sep
}

// figures : « 2,5 Go » → « 2.5 GB », « 90 % » → « 90% ».
func figures(s string) string {
	if !strings.ContainsAny(s, "0123456789") {
		return s
	}
	s = strings.NewReplacer("\u00a0", " ", "\u202f", " ").Replace(s)
	s = percent.ReplaceAllString(s, "$1%")
	s = frenchUnit.ReplaceAllStringFunc(s, func(u string) string { return u[:1] + units[u[2:]] })
	return frenchNumber.ReplaceAllString(s, "$1.$2")
}

func sameCase(from, to string) string {
	r, _ := utf8.DecodeRuneInString(from)
	t, n := utf8.DecodeRuneInString(to)
	if unicode.IsUpper(r) {
		return string(unicode.ToUpper(t)) + to[n:]
	}
	return to
}

// ── Réponses JSON ──

// yours : ce que l'utilisateur a écrit ou choisi, ou un nom. Jamais traduit.
var yours = map[string]bool{"name": true, "game": true, "content": true, "aiText": true, "url": true, "path": true, "question": true, "user": true,
	"login": true, "notes": true, "tags": true, "channel": true, "id": true, "author": true, "model": true, "folder": true, "files": true, "announceText": true, "description": true, "favorites": true, "partial": true}

// sentences : les champs où Hune écrit plusieurs phrases à la suite. Ailleurs, seul un texte connu en entier est traduit.
var sentences = map[string]bool{"message": true, "text": true, "reason": true, "detail": true, "verdict": true, "headline": true, "warnings": true}

// JSON traduit une réponse déjà écrite en JSON.
func JSON(b []byte) []byte {
	if !english.Load() {
		return b
	}
	var v any
	d := json.NewDecoder(strings.NewReader(string(b)))
	d.UseNumber()
	if d.Decode(&v) != nil {
		return b
	}
	out, err := json.Marshal(walk("", v))
	if err != nil {
		return b
	}
	return out
}

func walk(key string, v any) any {
	switch x := v.(type) {
	case string:
		if x == "" || yours[key] {
			return x
		}
		if sentences[key] || strings.HasSuffix(strings.ToLower(key), "error") {
			return T(x)
		}
		if to, ok := whole(x); ok {
			return to
		}
	case []any:
		for i := range x {
			x[i] = walk(key, x[i])
		}
	case map[string]any:
		_, colored := x["color"]        // texte d'une scène OBS : celui de l'utilisateur
		group, _ := x["group"].(string) // scènes et sons d'OBS dans les raccourcis : leur vrai nom
		for k := range x {
			if k == "label" && (group == "scene" || group == "sound") {
				continue
			}
			if k == "text" && colored || k == "parts" { // parts : messages du chat Twitch
				continue
			}
			x[k] = walk(k, x[k])
		}
	}
	return v
}

// Prompt : la même consigne pour l'IA, avec une réponse demandée dans la langue choisie.
func Prompt(s string) string {
	if !english.Load() {
		return s
	}
	s = strings.NewReplacer("Français, tutoiement", "Anglais, ton direct", "en français", "en anglais", "francophone", "qui écrit en anglais").Replace(s)
	return s + "\nWrite everything the user will read in English, even when the data is in French."
}

var everything = sync.OnceValue(func() string {
	var b strings.Builder
	for fr := range en {
		b.WriteString(strings.ToLower(plain.Replace(fr)) + "\n")
	}
	return b.String()
})

// Known dit si un bout de texte français fait partie du catalogue (pour les tests).
func Known(piece string) bool {
	return strings.Contains(everything(), strings.ToLower(strings.Trim(plain.Replace(piece), " .…:·\n")))
}
