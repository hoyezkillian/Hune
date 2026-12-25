// Package autostart lance Hune à l'ouverture de la session Windows.
//
// Comment : Windows lance tout ce qui est inscrit dans la clé de registre « Run » de
// l'utilisateur (HKCU\Software\Microsoft\Windows\CurrentVersion\Run). On y écrit le chemin
// du .exe suivi de -background : Hune démarre près de l'horloge, sans ouvrir de fenêtre.
// Cette clé appartient à l'utilisateur : pas besoin des droits administrateur, et Hune
// n'en reçoit pas au démarrage non plus.
//
// C'est toujours un choix de l'utilisateur, jamais activé tout seul.
package autostart

import (
	"errors"
	"log"
	"net/http"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

// Flag : option du .exe qui démarre Hune sans rien ouvrir à l'écran.
const Flag = "-background"

// State : ce que renvoie GET /api/autostart.
type State struct {
	// Supported = false hors Windows et pour une version de développement (go run),
	// dont le .exe temporaire disparaît.
	Supported bool `json:"supported"`
	Enabled   bool `json:"enabled"`
}

var (
	errUnsupported = errors.New("autostart not supported on this system")
	// errOffByUser : version du Store. Coupé dans les Paramètres, seul l'utilisateur peut le remettre.
	errOffByUser = errors.New("startup task disabled in Windows settings")
)

// entry : l'inscription dans Windows (autostart_windows.go), remplacée dans les tests.
type entry interface {
	// enabled : inscrit, et pas coupé depuis le Gestionnaire des tâches.
	enabled() (bool, error)
	enable() error
	disable() error
	// repair remet le bon chemin si le .exe inscrit n'existe plus (fichier déplacé).
	repair() error
}

type Module struct{ e entry }

// New prépare le module et répare l'inscription si le .exe a changé de place.
func New(version string) *Module {
	if version == "dev" {
		return &Module{}
	}
	m := &Module{e: newEntry()}
	if m.e != nil {
		if err := m.e.repair(); err != nil {
			log.Printf("démarrage avec Windows : %v", err)
		}
	}
	return m
}

func (m *Module) state() (State, error) {
	if m.e == nil {
		return State{}, nil
	}
	on, err := m.e.enabled()
	return State{Supported: true, Enabled: on}, err
}

func (m *Module) set(on bool) error {
	switch {
	case m.e == nil:
		return errUnsupported
	case on:
		return m.e.enable()
	default:
		return m.e.disable()
	}
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	reply := func(w http.ResponseWriter) {
		s, err := m.state()
		if err != nil {
			log.Printf("autostart: %v", err)
			httpx.Error(w, http.StatusInternalServerError, "Windows n’a pas donné la liste des programmes lancés au démarrage.")
			return
		}
		httpx.JSON(w, s)
	}
	add("GET /api/autostart", func(w http.ResponseWriter, r *http.Request) { reply(w) })
	add("PUT /api/autostart", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Enabled *bool `json:"enabled"`
		}
		if !httpx.Decode(w, r, 1<<10, &in) {
			return
		}
		if in.Enabled == nil {
			httpx.Error(w, http.StatusBadRequest, "enabled is required")
			return
		}
		if err := m.set(*in.Enabled); errors.Is(err, errUnsupported) {
			httpx.Error(w, http.StatusNotImplemented, "Le démarrage automatique n’existe que dans l’application Windows.")
			return
		} else if errors.Is(err, errOffByUser) {
			httpx.Error(w, http.StatusConflict, "Tu l’as coupé dans Windows : remets-le dans Paramètres › Applications › Démarrage.")
			return
		} else if err != nil {
			log.Printf("autostart: %v", err)
			httpx.Error(w, http.StatusInternalServerError, "Windows a refusé de changer ce réglage.")
			return
		}
		reply(w)
	})
}
