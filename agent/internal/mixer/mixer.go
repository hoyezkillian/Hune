// Package mixer règle le son de chaque appli, comme le « mélangeur de volume » de Windows.
package mixer

import (
	"errors"
	"sort"
	"strings"
)

// App : une appli qui a du son. Elle peut avoir plusieurs pistes (un navigateur, par exemple) :
// Hune les règle ensemble.
type App struct {
	ID     string `json:"id"` // nom du programme, sans .exe
	Name   string `json:"name"`
	Volume int    `json:"volume"` // 0 à 100
	Muted  bool   `json:"muted"`
	Active bool   `json:"active"` // du son sort en ce moment
}

// Level : le volume général du PC.
type Level struct {
	Volume int  `json:"volume"`
	Muted  bool `json:"muted"`
}

type State struct {
	Master *Level `json:"master"` // nil : aucune sortie audio
	Apps   []App  `json:"apps"`
}

// Change : un champ nil reste comme il est.
type Change struct {
	ID     string `json:"id"` // "" : le volume général
	Volume *int   `json:"volume"`
	Muted  *bool  `json:"muted"`
}

// SystemID : les sons de Windows (notifications).
const SystemID = "windows"

var (
	ErrUnsupported = errors.New("le son par appli se règle sur un PC Windows")
	errGone        = errors.New("cette appli n’a plus de son")
)

// hidden : morceaux de Hune ou de Windows qui ouvrent une piste sans rien jouer d'utile.
var hidden = map[string]bool{"hune": true, "audiodg": true}

// track : une piste telle que Windows la donne.
type track struct {
	id, name string
	volume   float32
	muted    bool
	active   bool
}

// group range les pistes par appli. L'ordre ne dépend pas du son en cours : un curseur ne
// doit pas changer de place pendant qu'on le vise.
func group(tracks []track) []App {
	byID := map[string]*App{}
	for _, t := range tracks {
		if t.id == "" || hidden[t.id] {
			continue
		}
		a := byID[t.id]
		if a == nil {
			a = &App{ID: t.id, Name: t.name, Muted: true}
			byID[t.id] = a
		}
		a.Volume = max(a.Volume, percent(t.volume))
		a.Muted = a.Muted && t.muted
		a.Active = a.Active || t.active
	}
	out := []App{}
	for _, a := range byID {
		out = append(out, *a)
	}
	sort.Slice(out, func(i, j int) bool {
		if (out[i].ID == SystemID) != (out[j].ID == SystemID) {
			return out[j].ID == SystemID
		}
		return strings.ToLower(out[i].Name)+out[i].ID < strings.ToLower(out[j].Name)+out[j].ID
	})
	return out
}

func percent(v float32) int { return int(min(1, max(0, v))*100 + 0.5) }

func scalar(p int) float32 { return float32(min(100, max(0, p))) / 100 }

// programOf : « C:\Jeux\Hades.exe » → « hades ».
func programOf(path string) string {
	base := strings.ToLower(path[strings.LastIndexAny(path, `\/`)+1:])
	return strings.TrimSuffix(base, ".exe")
}

// pathInSession lit le programme dans l'identifiant d'une piste, quand Windows refuse de dire
// à qui est le processus : « {…}|\Device\HarddiskVolume3\Jeux\Hades.exe%b{…} ».
func pathInSession(id string) string {
	_, rest, ok := strings.Cut(id, "|")
	if !ok {
		return ""
	}
	path, _, _ := strings.Cut(rest, "%b")
	if !strings.HasSuffix(strings.ToLower(path), ".exe") {
		return ""
	}
	return path
}
