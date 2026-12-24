package live

// Actions rapides : ce qu'un raccourci clavier ou une touche de Stream Deck peut faire dans OBS.

import (
	"context"
	"errors"
	"strings"
	"sync"
	"time"
)

// QuickAction : même forme que shortcuts.Action, pour que les deux modules restent séparés.
type QuickAction struct {
	ID    string `json:"id"`
	Group string `json:"group"`
	Label string `json:"label"`
	On    bool   `json:"on"`
	Mic   bool   `json:"mic"`
}

const (
	quickFor = 700 * time.Millisecond // la page et le Stream Deck relisent l'état chaque seconde
	armedFor = 3 * time.Second
)

type quickState struct {
	mu    sync.Mutex
	at    time.Time
	list  []QuickAction
	armed time.Time // premier appui sur « Live » : le second doit arriver avant
}

// QuickActions lit l'essentiel d'OBS : scènes, sons coupés, live et enregistrement.
// Sans OBS, la liste est vide.
func (m *Module) QuickActions(ctx context.Context) []QuickAction {
	m.mu.Lock()
	offline := m.obsErr != "" || m.s.OBSAddr == ""
	m.mu.Unlock()
	q := &m.quick
	q.mu.Lock()
	defer q.mu.Unlock()
	if offline {
		q.at = time.Time{}
		return nil
	}
	if time.Since(q.at) > quickFor {
		list, err := m.readQuick(ctx)
		if err != nil {
			return nil
		}
		q.list, q.at = list, time.Now()
	}
	return q.list
}

func (m *Module) readQuick(ctx context.Context) ([]QuickAction, error) {
	names, current, err := m.obs.sceneNames(ctx)
	if err != nil {
		return nil, err
	}
	var out []QuickAction
	for _, n := range names {
		out = append(out, QuickAction{ID: "scene:" + n, Group: "scene", Label: n, On: n == current})
	}
	inputs, err := m.obs.inputs(ctx)
	if err != nil {
		return nil, err
	}
	for _, in := range inputs {
		if k := soundKind(in.Kind); k != "mic" && k != "desktop" {
			continue
		}
		var v struct {
			Muted bool `json:"inputMuted"`
		}
		if m.obs.Request(ctx, "GetInputMute", map[string]any{"inputName": in.Name}, &v) == nil {
			out = append(out, QuickAction{ID: "sound:" + in.Name, Group: "sound", Label: in.Name, On: v.Muted, Mic: soundKind(in.Kind) == "mic"})
		}
	}
	var stream, record struct {
		Active bool `json:"outputActive"`
	}
	if err := m.obs.Request(ctx, "GetStreamStatus", nil, &stream); err != nil {
		return nil, err
	}
	if err := m.obs.Request(ctx, "GetRecordStatus", nil, &record); err != nil {
		return nil, err
	}
	return append(out,
		QuickAction{ID: "live:stream", Group: "live", Label: "Live", On: stream.Active},
		QuickAction{ID: "live:record", Group: "live", Label: "Enregistrement", On: record.Active},
		QuickAction{ID: "live:replay", Group: "live", Label: "Garder le moment"},
	), nil
}

// RunQuick fait une action. Le second résultat est faux si elle ne concerne pas OBS.
func (m *Module) RunQuick(ctx context.Context, id string) (string, bool, error) {
	group, name, _ := strings.Cut(id, ":")
	var msg string
	var err error
	switch {
	case group == "scene":
		msg, err = "affichée", m.obs.Request(ctx, "SetCurrentProgramScene", map[string]any{"sceneName": name}, nil)
		if isGone(err) {
			err = errors.New("cette scène n’existe plus dans OBS")
		}
	case group == "sound":
		var v struct {
			Muted bool `json:"inputMuted"`
		}
		err = m.obs.Request(ctx, "ToggleInputMute", map[string]any{"inputName": name}, &v)
		msg = "son remis"
		if v.Muted {
			msg = "son coupé"
		}
	case id == "live:stream":
		msg, err = m.toggleStream(ctx)
	case id == "live:record":
		var v struct {
			Active bool `json:"outputActive"`
		}
		err = m.obs.Request(ctx, "ToggleRecord", nil, &v)
		msg = "arrêté"
		if v.Active {
			msg = "lancé"
		}
	case id == "live:replay":
		msg, err = m.saveReplay(ctx)
	default:
		return "", false, nil
	}
	m.quick.mu.Lock()
	m.quick.at = time.Time{} // l'état vient de changer
	m.quick.mu.Unlock()
	return msg, true, err
}

// toggleStream lance ou arrête le live, au second appui seulement : une touche frôlée
// en jeu ne doit ni te mettre en direct, ni couper ton live.
func (m *Module) toggleStream(ctx context.Context) (string, error) {
	var v struct {
		Active bool `json:"outputActive"`
	}
	if err := m.obs.Request(ctx, "GetStreamStatus", nil, &v); err != nil {
		return "", err
	}
	m.quick.mu.Lock()
	sure := time.Since(m.quick.armed) < armedFor
	m.quick.armed = time.Now()
	if sure {
		m.quick.armed = time.Time{}
	}
	m.quick.mu.Unlock()
	switch {
	case !sure && v.Active:
		return "appuie encore une fois pour arrêter le live", nil
	case !sure:
		return "appuie encore une fois pour lancer le live", nil
	case v.Active:
		return "arrêté", m.obs.Request(ctx, "StopStream", nil, nil)
	}
	return "lancé", m.obs.Request(ctx, "StartStream", nil, nil)
}

// saveReplay enregistre les dernières secondes. OBS doit déjà les garder en mémoire : si ce
// n'est pas le cas, le premier appui l'active.
func (m *Module) saveReplay(ctx context.Context) (string, error) {
	var v struct {
		Active bool `json:"outputActive"`
	}
	if err := m.obs.Request(ctx, "GetReplayBufferStatus", nil, &v); err != nil {
		if hasCode(err, 604) { // InvalidResourceState : la fonction est éteinte dans OBS
			return "", errors.New("active d’abord le « tampon de relecture » dans OBS : Paramètres › Sortie")
		}
		return "", err
	}
	if !v.Active {
		return "OBS garde maintenant les dernières secondes : appuie quand il se passe quelque chose", m.obs.Request(ctx, "StartReplayBuffer", nil, nil)
	}
	return "moment enregistré", m.obs.Request(ctx, "SaveReplayBuffer", nil, nil)
}
