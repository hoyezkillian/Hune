// Package transfer enregistre les réglages de Hune dans un fichier, pour les retrouver sur un
// autre PC ou après une réinstallation.
//
//  1. POST /api/transfer/save rassemble les réglages des modules (files.go), ce que tu as écrit
//     (tables.go) et les réglages d'affichage envoyés par la page, dans un fichier .hune (du JSON).
//  2. Les secrets (mots de passe, jetons, clés, adresses Discord) n'y sont que si un mot de passe
//     est choisi : ils sont alors chiffrés (secrets.go). Sans lui, ils sont retirés.
//  3. POST /api/transfer/restore range le fichier choisi dans `restore.json`, puis relance Hune :
//     Apply (apply.go) le met en place au démarrage, avant que les modules ne lisent leurs réglages.
package transfer

import (
	"encoding/json"
	"slices"
	"strings"
)

// source : un fichier de réglages d'un module.
type source struct {
	name string // nom du fichier, à côté du jeton ; son texte est dans web/src/modules/transfer/items.ts
	// only : les seules parties reprises. Vide = tout le fichier : une nouvelle option d'un module
	// est alors sauvegardée toute seule.
	only []string
	// lists : listes complétées sans rien retirer de ce PC, élément par élément (champ « id »).
	// "" désigne le fichier entier.
	lists []string
	// secret : tout le fichier est secret (jetons de connexion).
	secret bool
}

// sources : les réglages repris. Un nouveau fichier de réglages s'ajoute ici, ou dans leftOut :
// un test (cmd/hune) refuse un fichier oublié.
var sources = []source{
	{name: "language.json"},
	{name: "config.json"},
	{name: "twitch.json"},
	{name: "live.json", only: []string{"settings", "reports"}, lists: []string{"reports"}},
	{name: "gaming.json"},
	{name: "brief.json", only: []string{"settings"}},
	{name: "modes.json", only: []string{"modes"}},
	{name: "shortcuts.json"},
	{name: "panel.json"},
	{name: "challenge.json"},
	{name: "challenge-image.json"},
	{name: "voice.json", only: []string{"on", "sound"}}, // le micro lui-même est propre à ce PC
	{name: "tidy.json", only: []string{"choices"}},
	{name: "editor.json"},
	{name: "publish.json", secret: true},
	{name: "notices.json"},
	{name: "reminders.json", only: []string{"reminders"}, lists: []string{"reminders"}},
	{name: "backups.json", lists: []string{""}},
}

// leftOut : les fichiers laissés sur chaque PC, et pourquoi.
var leftOut = map[string]string{
	"auth.json":     "mot de passe de ce Hune-là",
	"deck.json":     "clé du Stream Deck, propre à ce PC",
	"chat-obs.json": "clé du chat dans OBS : une autre est créée, et OBS reçoit la nouvelle adresse",
	"actions.json":  "adresses bloquées dans le pare-feu de ce PC",
	"server.json":   "clé du serveur, une par PC",
	"toolbox.json":  "dernier rangement des téléchargements de ce PC",
	"history.db":    "événements de sécurité de ce PC",
	"savings.db":    "applis évitées sur ce PC",
	"clips.db":      "comptes du chat, gardés 60 jours",
}

// Known dit si un fichier de réglages a été pensé pour la sauvegarde.
func Known(name string) bool {
	if _, ok := leftOut[name]; ok {
		return true
	}
	for _, s := range sources {
		if s.name == name {
			return true
		}
	}
	for _, t := range tables {
		if t.db == name {
			return true
		}
	}
	return false
}

// isSecret reconnaît un secret au nom de son champ : un module qui en ajoute un est protégé
// sans rien écrire ici. `value` vide n'est pas un secret : il n'y a rien à cacher.
func isSecret(file, key string, value any) bool {
	if value == nil || value == "" {
		return false
	}
	if file == "twitch.json" && key == "user" { // le compte connecté : inutile sans ses jetons
		return true
	}
	if _, text := value.(string); !text {
		return false
	}
	k := strings.ToLower(key)
	for _, end := range []string{"password", "secret", "token", "webhook", "topic", "key"} {
		if strings.HasSuffix(k, end) {
			return true
		}
	}
	return false
}

// split sépare un réglage de ses secrets, rangés par chemin ("settings/obsPassword").
func split(s source, doc any) (plain any, secrets map[string]any) {
	secrets = map[string]any{}
	if s.secret {
		return nil, map[string]any{"": doc}
	}
	var walk func(v any, path string) any
	walk = func(v any, path string) any {
		m, ok := v.(map[string]any)
		if !ok {
			return v
		}
		out := map[string]any{}
		for k, x := range m {
			if isSecret(s.name, k, x) {
				secrets[path+k] = x
				continue
			}
			out[k] = walk(x, path+k+"/")
		}
		return out
	}
	return walk(doc, ""), secrets
}

// join remet les secrets à leur place.
func join(plain any, secrets map[string]any) any {
	if whole, ok := secrets[""]; ok {
		return whole
	}
	for path, v := range secrets {
		m, ok := plain.(map[string]any)
		parts := strings.Split(path, "/")
		for _, p := range parts[:len(parts)-1] {
			if !ok {
				break
			}
			m, ok = m[p].(map[string]any)
		}
		if ok {
			m[parts[len(parts)-1]] = v
		}
	}
	return plain
}

// anchors : à quel service un secret appartient. S'il change, le secret de ce PC ne suit pas :
// une clé ne doit jamais partir vers un autre service que le sien.
var anchors = []string{"kind", "baseUrl", "clientId", "obsAddr"}

// exact : listes de choix où une ligne absente veut dire quelque chose (pas de raccourci, type de
// notification laissé par défaut). Elles sont reprises telles quelles, sans mélange.
var exact = []string{"keys", "renamed", "phoneKinds", "choices"}

// merge pose les réglages sauvegardés par-dessus ceux de ce PC. Une case vide dans la sauvegarde
// n'efface rien ici : ni un réglage qu'elle ne connaît pas, ni un compte qu'elle ne contient pas.
func merge(file string, saved, local any) any {
	s, ok1 := saved.(map[string]any)
	l, ok2 := local.(map[string]any)
	if !ok1 || !ok2 {
		if saved == nil || saved == "" {
			return local
		}
		return saved
	}
	out := map[string]any{}
	for k, v := range s {
		if lv, here := l[k]; here && !isSecret(file, k, lv) && !slices.Contains(exact, k) {
			v = merge(file, v, lv)
		}
		out[k] = v
	}
	same := true
	for _, a := range anchors {
		same = same && (out[a] == l[a] || empty(out[a]) && empty(l[a]))
	}
	for k, lv := range l {
		if _, saved := s[k]; isSecret(file, k, lv) && empty(out[k]) && same || !isSecret(file, k, lv) && !saved && !slices.Contains(exact, k) {
			out[k] = lv
		}
	}
	return out
}

func empty(v any) bool { return v == nil || v == "" }

// union complète la liste de ce PC avec les éléments sauvegardés qui n'y sont pas.
func union(saved, local any) any {
	out, _ := local.([]any)
	seen := map[string]bool{}
	for _, x := range out {
		seen[id(x)] = true
	}
	list, _ := saved.([]any)
	for _, x := range list {
		if i := id(x); i != "" && !seen[i] {
			seen[i] = true
			out = append(out, x)
		}
	}
	if out == nil {
		out = []any{}
	}
	return out
}

func id(x any) string {
	m, _ := x.(map[string]any)
	s, _ := m["id"].(string)
	return s
}

// decode garde les grands nombres tels quels (json.Number), pour ne rien arrondir.
func decode(b []byte, v any) error {
	d := json.NewDecoder(strings.NewReader(string(b)))
	d.UseNumber()
	return d.Decode(v)
}
