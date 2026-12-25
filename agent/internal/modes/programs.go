package modes

// Ce que les modes savent faire avec les programmes, prêté à « Tout ranger » (package tidy) :
// lister ce qui est ouvert, fermer en douceur, rouvrir.

import (
	"context"
	"path/filepath"
	"strings"
)

// OpenApp : un programme qui a une fenêtre ouverte.
type OpenApp struct {
	Program
	Exe string // chemin complet, donné par Windows
}

// Available dit s'il y a un bureau Windows à piloter.
func (m *Module) Available() bool { return m.desk != nil }

// OpenApps liste les programmes qui ont une fenêtre, sans Windows, Hune, ni OBS.
func (m *Module) OpenApps(ctx context.Context) ([]OpenApp, error) {
	procs, err := m.desk.Procs(ctx)
	if err != nil {
		return nil, err
	}
	exes := map[string]string{}
	for _, p := range procs {
		if p.Windowed {
			exes[baseName(p.Name)] = p.Exe
		}
	}
	out := []OpenApp{}
	for _, r := range m.running(procs) {
		if r.Windowed {
			out = append(out, OpenApp{r.Program, exes[r.Name]})
		}
	}
	return out, nil
}

// CloseApps ferme ces programmes comme un mode : jamais de force s'ils gardent une fenêtre.
func (m *Module) CloseApps(ctx context.Context, list []Program) ([]Result, error) {
	safe := []Program{}
	for _, p := range list {
		if !isProtected(p.Name) {
			safe = append(safe, p)
		}
	}
	if !m.run.TryLock() {
		return nil, ErrBusy
	}
	defer m.run.Unlock()
	return m.apply(ctx, Mode{Close: safe})
}

// StartID cherche l'identifiant du menu Démarrer d'un programme, "" s'il n'y est pas.
func (m *Module) StartID(ctx context.Context, p Program) string {
	apps, err := m.listApps(ctx)
	if err != nil {
		return ""
	}
	for _, a := range apps {
		if sameApp(Item{ID: a.ID, Name: a.Name}, p) {
			return a.ID
		}
	}
	return ""
}

// OpenAgain rouvre un programme : par le menu Démarrer s'il y est (son dossier peut changer à
// chaque mise à jour, comme Discord), sinon par son fichier .exe.
func (m *Module) OpenAgain(startID, exe string) error {
	if startID != "" {
		return m.desk.Launch(startID)
	}
	if !strings.EqualFold(filepath.Ext(exe), ".exe") {
		return ErrNotSet
	}
	return m.desk.LaunchFile(exe)
}
