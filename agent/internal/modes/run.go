package modes

// Lancer un mode : demander aux programmes de se fermer, ouvrir le reste, puis regarder
// ce qui s'est vraiment passé pour le dire à l'utilisateur.

import (
	"context"
	"time"
)

// App : une appli du menu Démarrer.
type App struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Proc : un processus de l'utilisateur.
type Proc struct {
	PID, Parent int32
	Name        string // chrome.exe
	Exe         string // chemin complet
	Windowed    bool   // au moins une fenêtre ouverte (même réduite)
}

// desktop : ce que l'on demande à Windows. Une interface, pour tester sans Windows.
type desktop interface {
	Apps(ctx context.Context) ([]App, error)
	// Procs ne renvoie que les programmes de l'utilisateur : ni Windows, ni la fenêtre de Hune.
	Procs(ctx context.Context) ([]Proc, error)
	Label(exe string) string // nom lisible du programme, "" si inconnu
	AskClose(p Proc) error   // comme un clic sur la croix de ses fenêtres
	Kill(p Proc) error
	Launch(id string) error
	LaunchFile(exe string) error // un .exe absent du menu Démarrer
	OpenURL(url string) error
}

// Result : ce qui est arrivé à une appli.
//
//	opened, already (déjà ouverte), failed
//	closed, waiting (elle attend une réponse, sûrement « Enregistrer ? »), refused
//	spared (protégée, voir once)
type Result struct {
	Name   string `json:"name"`
	Action string `json:"action"`
}

func (m *Module) apply(ctx context.Context, md Mode) ([]Result, error) {
	procs, err := m.desk.Procs(ctx)
	if err != nil {
		return nil, err
	}
	out := []Result{}

	// 1. Demander la fermeture. Un programme sans fenêtre (caché près de l'horloge) n'a rien
	// à enregistrer : on l'arrête directement.
	type closing struct {
		Program
		refused bool
	}
	var pending []*closing
	for _, c := range md.Close {
		group := named(procs, c.Name)
		if len(group) == 0 {
			continue // déjà fermé : rien à raconter
		}
		x := &closing{Program: c}
		pending = append(pending, x)
		if hasWindow(group) || c.Name == "steam" {
			for _, p := range group {
				if p.Windowed || c.Name == "steam" {
					x.refused = m.desk.AskClose(p) != nil || x.refused
				}
			}
			continue
		}
		x.refused = !m.killAll(group)
	}

	// 2. Ouvrir, sans attendre les fermetures.
	for _, it := range md.Open {
		r := Result{Name: it.Name, Action: "opened"}
		switch {
		case it.Kind == "site":
			if m.desk.OpenURL(it.ID) != nil {
				r.Action = "failed"
			}
		case m.isOpen(it, procs):
			r.Action = "already"
		case m.desk.Launch(it.ID) != nil:
			r.Action = "failed"
		}
		out = append(out, r)
	}

	// 3. Attendre que les programmes se ferment.
	left := func() (alive []*closing, now []Proc) {
		now, err := m.desk.Procs(ctx)
		if err != nil {
			return pending, nil
		}
		for _, x := range pending {
			if len(named(now, x.Name)) > 0 {
				alive = append(alive, x)
			}
		}
		return alive, now
	}
	alive, now := pending, procs
	for end := time.Now().Add(m.grace); len(pending) > 0; {
		if alive, now = left(); len(alive) == 0 || time.Now().After(end) {
			break
		}
		time.Sleep(m.poll)
	}

	// 4. Ceux qui restent : sans fenêtre, ils se sont cachés près de l'horloge et on les arrête.
	// Avec une fenêtre, ils attendent une réponse : on n'y touche pas.
	state := map[string]string{}
	for _, x := range alive {
		group := named(now, x.Name)
		switch {
		case x.refused:
			state[x.Name] = "refused"
		case len(group) == 0 || hasWindow(group) || x.Name == "steam": // Steam finit ses téléchargements seul
			state[x.Name] = "waiting"
		case !m.killAll(group):
			state[x.Name] = "refused"
		}
	}
	for _, x := range pending {
		action := state[x.Name]
		if action == "" {
			action = "closed"
		}
		out = append(out, Result{Name: x.Label, Action: action})
	}
	return out, nil
}

// killAll arrête tous les processus d'un programme. Vrai si le programme est arrêté : quand
// le processus principal part, ses enfants disparaissent souvent avant leur tour.
func (m *Module) killAll(group []Proc) bool {
	killed := false
	for _, p := range group {
		killed = m.desk.Kill(p) == nil || killed
	}
	return killed
}

func (m *Module) isOpen(it Item, procs []Proc) bool {
	for _, p := range procs {
		if p.Windowed && sameApp(it, Program{Name: baseName(p.Name), Label: m.desk.Label(p.Exe)}) {
			return true
		}
	}
	return false
}

func named(procs []Proc, name string) []Proc {
	var out []Proc
	for _, p := range procs {
		if baseName(p.Name) == name {
			out = append(out, p)
		}
	}
	return out
}

func hasWindow(procs []Proc) bool {
	for _, p := range procs {
		if p.Windowed {
			return true
		}
	}
	return false
}

// withoutTree retire les processus roots et tous leurs descendants (la fenêtre de Hune
// est un Edge ou un Chrome : fermer « Edge » ne doit pas fermer Hune).
func withoutTree(procs []Proc, roots map[int32]bool) []Proc {
	if len(roots) == 0 {
		return procs
	}
	for grew := true; grew; {
		grew = false
		for _, p := range procs {
			if !roots[p.PID] && roots[p.Parent] {
				roots[p.PID], grew = true, true
			}
		}
	}
	var out []Proc
	for _, p := range procs {
		if !roots[p.PID] {
			out = append(out, p)
		}
	}
	return out
}
