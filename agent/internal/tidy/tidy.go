// Package tidy : « Tout ranger ». Ferme les applis qui traînent, met les onglets du navigateur
// de côté, et rouvre le tout quand on veut.
//
// Les règles à garder :
//   - la liste mise de côté est écrite sur le disque AVANT de fermer quoi que ce soit ;
//   - rien n'est fermé de force : un travail non enregistré garde sa fenêtre (package modes) ;
//   - un navigateur n'est jamais fermé comme une appli, car ses onglets seraient perdus :
//     Hune passe par son extension (link.go), et sans elle il n'y touche pas ;
//   - la page n'envoie que des noms de programmes ouverts et des numéros d'onglets, jamais un
//     chemin ni une adresse ;
//   - les onglets mis de côté restent dans tidy.json, sur ce PC.
package tidy

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/procs"
	"github.com/hoyezkillian/hune/agent/internal/text"
)

const (
	recent    = 10 * time.Minute // utilisée depuis moins longtemps : on ne propose pas de la fermer
	keepOld   = 20               // rangements déjà rouverts gardés dans la liste
	wakeAfter = 20 * time.Second // le temps qu'un navigateur s'ouvre et que l'extension réponde
)

// Browsers : navigateurs reconnus. Ceux à true acceptent l'extension de Hune.
var Browsers = map[string]bool{"chrome": true, "msedge": true, "brave": true, "vivaldi": true, "opera": true, "firefox": false}

// Musique et vocal : souvent utilisés sans être au premier plan, donc laissés par défaut.
var ambient = []string{"spotify", "deezer", "applemusic", "amazon music", "vlc", "discord", "teamspeak", "ts3client_win64"}

// Apps : ce que tidy demande au bureau (modes.Module).
type Apps interface {
	Available() bool
	OpenApps(ctx context.Context) ([]modes.OpenApp, error)
	CloseApps(ctx context.Context, list []modes.Program) ([]modes.Result, error)
	StartID(ctx context.Context, p modes.Program) string
	OpenAgain(startID, exe string) error
}

type Deps struct {
	Apps     Apps
	OpenURL  func(string) error
	Live     func() bool                    // un live est en cours
	GameExes func(context.Context) []string // programmes du jeu en cours
}

// SavedApp : une appli mise de côté.
type SavedApp struct {
	Name    string `json:"name"`
	Label   string `json:"label"`
	StartID string `json:"startId,omitempty"`
	Exe     string `json:"exe,omitempty"`
}

// SavedTab : un onglet mis de côté.
type SavedTab struct {
	URL    string `json:"url"`
	Title  string `json:"title"`
	Pinned bool   `json:"pinned,omitempty"`
}

// SavedBrowser : les onglets d'un navigateur, fenêtre par fenêtre.
type SavedBrowser struct {
	SavedApp
	Client  string       `json:"client"` // l'extension d'où ils viennent (un profil de navigateur)
	Windows [][]SavedTab `json:"windows"`
	ids     []int        // numéros des onglets, dans l'ordre, le temps du rangement
}

// Stash : ce qu'un clic sur « Tout ranger » a mis de côté.
type Stash struct {
	ID       string         `json:"id"`
	At       time.Time      `json:"at"`
	OpenedAt *time.Time     `json:"openedAt"` // rouvert à cette heure
	Apps     []SavedApp     `json:"apps"`
	Browsers []SavedBrowser `json:"browsers"`
}

func (s Stash) tabs() int {
	n := 0
	for _, b := range s.Browsers {
		for _, w := range b.Windows {
			n += len(w)
		}
	}
	return n
}

type file struct {
	Key     string          `json:"key"`     // clé de l'extension, sans autre pouvoir
	Choices map[string]bool `json:"choices"` // ce que l'utilisateur a coché (true) ou décoché
	Stashes []Stash         `json:"stashes"` // le plus récent en premier
}

type Module struct {
	path string
	deps Deps
	link *link

	run  sync.Mutex // un seul rangement (ou retour) à la fois
	mu   sync.Mutex
	data file

	focusMu  sync.Mutex
	lastUsed map[string]time.Time

	wake, poll time.Duration // raccourcis dans les tests

	// OnTidied est appelé après chaque rangement, avec ce qui a vraiment été fermé. Optionnel.
	OnTidied func(apps, tabs int)
}

// New lit tidy.json. url : adresse de Hune vue de ce PC, donnée à l'extension.
func New(path, url string, deps Deps) *Module {
	m := &Module{path: path, deps: deps, lastUsed: map[string]time.Time{}, wake: wakeAfter, poll: 300 * time.Millisecond}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.data); err != nil {
			// Une liste d'onglets ne se jette pas : on la garde à côté avant de repartir de zéro.
			log.Printf("tidy.json : %v", err)
			_ = os.Rename(path, path+".illisible")
			m.data = file{}
		}
	}
	if m.data.Choices == nil {
		m.data.Choices = map[string]bool{}
	}
	if len(m.data.Key) != 64 {
		m.data.Key = randomHex(32)
		if err := m.saveLocked(); err != nil {
			log.Printf("tidy.json : %v", err)
		}
	}
	m.link = newLink(filepath.Join(filepath.Dir(path), "extension-navigateur"), url, m.data.Key)
	return m
}

// saveLocked écrit dans un fichier à part puis le renomme : une coupure de courant ne peut pas
// laisser une liste d'onglets à moitié écrite.
func (m *Module) saveLocked() error {
	b, err := json.MarshalIndent(m.data, "", "  ")
	if err != nil {
		return err
	}
	tmp := m.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, m.path)
}

// Run note, toutes les 10 s, quel programme est au premier plan. Gardé en mémoire seulement.
func (m *Module) Run(ctx context.Context) {
	if !m.deps.Apps.Available() {
		return
	}
	t := time.NewTicker(10 * time.Second)
	defer t.Stop()
	for {
		if n := procs.BaseName(foreground()); n != "" {
			m.used(n, time.Now())
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (m *Module) used(name string, at time.Time) {
	m.focusMu.Lock()
	defer m.focusMu.Unlock()
	m.lastUsed[name] = at
}

// App : une appli ouverte, avec ce que Hune propose d'en faire.
type App struct {
	Name     string     `json:"name"`
	Label    string     `json:"label"`
	Selected bool       `json:"selected"` // cochée d'avance
	Reason   string     `json:"reason"`   // game, live, recent, ambient, kept ou ""
	LastUsed *time.Time `json:"lastUsed"` // null : pas utilisée depuis que Hune est lancé
}

// Browser : un navigateur ouvert.
type Browser struct {
	Name      string `json:"name"`
	Label     string `json:"label"`
	Supported bool   `json:"supported"` // l'extension existe pour lui
	Connected bool   `json:"connected"` // l'extension y est installée
}

// TabGroup : les onglets lus par une extension.
type TabGroup struct {
	Client string `json:"client"`
	Label  string `json:"label"`
	Tabs   []Tab  `json:"tabs"`
}

type Overview struct {
	Available bool       `json:"available"`
	Live      bool       `json:"live"`
	Apps      []App      `json:"apps"`
	Browsers  []Browser  `json:"browsers"`
	Tabs      []TabGroup `json:"tabs"`
	Stashes   []Stash    `json:"stashes"`
	Pairing   []Pairing  `json:"pairing"` // extensions installées depuis une boutique, à accepter
}

func (m *Module) Overview(ctx context.Context) (Overview, error) {
	ov := Overview{Available: m.deps.Apps.Available(), Apps: []App{}, Browsers: []Browser{}, Tabs: []TabGroup{}, Stashes: m.stashes(), Pairing: m.link.pairings()}
	if !ov.Available {
		return ov, nil
	}
	ov.Live = m.deps.Live != nil && m.deps.Live()
	open, err := m.deps.Apps.OpenApps(ctx)
	if err != nil {
		return ov, err
	}
	for _, g := range m.link.tabs(ctx) {
		for i := range g.Tabs {
			t := &g.Tabs[i]
			t.Selected = !ov.Live && !t.Pinned && !t.Audible
		}
		ov.Tabs = append(ov.Tabs, g)
	}
	var game []string
	if m.deps.GameExes != nil {
		game = m.deps.GameExes(ctx)
	}
	connected := m.link.browsers()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.focusMu.Lock()
	defer m.focusMu.Unlock()
	for _, a := range open {
		if supported, ok := Browsers[a.Name]; ok {
			ov.Browsers = append(ov.Browsers, Browser{a.Name, a.Label, supported, slices.Contains(connected, a.Name)})
			continue
		}
		x := App{Name: a.Name, Label: a.Label}
		at, seen := m.lastUsed[a.Name]
		if seen {
			x.LastUsed = &at
		}
		choice, chosen := m.data.Choices[a.Name]
		switch {
		case procs.In(a.Name, game):
			x.Reason = "game"
		case ov.Live:
			x.Reason = "live"
		case chosen && !choice:
			x.Reason = "kept"
		case seen && time.Since(at) < recent:
			x.Reason = "recent"
		case !chosen && procs.In(a.Name, ambient):
			x.Reason = "ambient"
		default:
			x.Selected = true
		}
		ov.Apps = append(ov.Apps, x)
	}
	return ov, nil
}

func (m *Module) stashes() []Stash {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]Stash{}, m.data.Stashes...)
}

// Request : ce que la page demande de ranger.
type Request struct {
	Apps []string `json:"apps"`
	Tabs []struct {
		Client string `json:"client"`
		IDs    []int  `json:"ids"`
	} `json:"tabs"`
	// Choices : les applis cochées ou décochées à la main, pour s'en souvenir la prochaine fois.
	Choices map[string]bool `json:"choices"`
}

// Report : ce qui s'est vraiment passé.
type Report struct {
	Stash    string   `json:"stash"` // "" si rien n'a été mis de côté
	Apps     int      `json:"apps"`
	Tabs     int      `json:"tabs"`
	Waiting  []string `json:"waiting"`  // attendent une réponse (« Enregistrer ? »)
	Refused  []string `json:"refused"`  // Windows a refusé
	TabsLeft int      `json:"tabsLeft"` // onglets restés ouverts
}

var (
	errBusy    = errors.New("un rangement est déjà en cours")
	errNothing = errors.New("rien à ranger : coche au moins une appli ou un onglet")
	errSave    = errors.New("impossible d'enregistrer la liste : Hune n'a rien fermé")
)

func (m *Module) Tidy(ctx context.Context, in Request) (Report, error) {
	rep := Report{Waiting: []string{}, Refused: []string{}}
	if !m.run.TryLock() {
		return rep, errBusy
	}
	defer m.run.Unlock()

	// 1. Relire ce qui est ouvert : la page a pu rester affichée longtemps.
	open, err := m.deps.Apps.OpenApps(ctx)
	if err != nil {
		log.Printf("tidy : %v", err)
		return rep, errors.New("Windows n'a pas donné la liste de tes applis. Réessaie dans un instant.")
	}
	st := Stash{ID: randomHex(8), At: time.Now().UTC(), Apps: []SavedApp{}, Browsers: []SavedBrowser{}}
	var closing []modes.Program
	for _, a := range open {
		if _, browser := Browsers[a.Name]; browser || !slices.Contains(in.Apps, a.Name) {
			continue
		}
		closing = append(closing, a.Program)
		st.Apps = append(st.Apps, SavedApp{Name: a.Name, Label: a.Label, StartID: m.deps.Apps.StartID(ctx, a.Program), Exe: a.Exe})
	}
	type job struct {
		client string
		ids    []int
	}
	var jobs []job
	if len(in.Tabs) > 0 {
		for _, g := range m.link.tabs(ctx) {
			var ids []int
			for _, t := range in.Tabs {
				if t.Client == g.Client {
					ids = append(ids, t.IDs...)
				}
			}
			b, kept := pick(g, ids)
			if len(kept) == 0 {
				continue
			}
			b.SavedApp = m.browserApp(ctx, m.link.browserOf(g.Client), g.Label, open)
			st.Browsers = append(st.Browsers, b)
			jobs = append(jobs, job{g.Client, kept})
		}
	}
	if len(closing) == 0 && len(jobs) == 0 {
		return rep, errNothing
	}

	// 2. Écrire la liste avant de fermer.
	m.mu.Lock()
	for name, yes := range in.Choices {
		if slices.ContainsFunc(open, func(a modes.OpenApp) bool { return a.Name == name }) {
			m.data.Choices[name] = yes
		}
	}
	before := m.data.Stashes
	m.data.Stashes = append([]Stash{st}, before...)
	err = m.saveLocked()
	if err != nil {
		m.data.Stashes = before
	}
	m.mu.Unlock()
	if err != nil {
		log.Printf("tidy.json : %v", err)
		return rep, errSave
	}

	// 3. Fermer les onglets et les applis en même temps.
	var wg sync.WaitGroup
	left := make([][]int, len(jobs))
	for i, j := range jobs {
		wg.Go(func() { left[i] = m.link.closeTabs(ctx, j.client, j.ids) })
	}
	var results []modes.Result
	var closeErr error
	if len(closing) > 0 {
		results, closeErr = m.deps.Apps.CloseApps(ctx, closing)
	}
	wg.Wait()

	// 4. Ne garder dans la liste que ce qui est parti. Une appli qui demande « Enregistrer ? »
	// y reste : elle se fermera sûrement juste après la réponse.
	refused := map[string]bool{}
	for _, r := range results {
		switch r.Action {
		case "waiting":
			rep.Waiting = append(rep.Waiting, r.Name)
		case "refused":
			refused[r.Name] = true
			rep.Refused = append(rep.Refused, r.Name)
		}
	}
	if closeErr != nil {
		log.Printf("tidy : %v", closeErr)
		for _, a := range st.Apps {
			refused[a.Label] = true
			rep.Refused = append(rep.Refused, a.Label)
		}
	}
	st.Apps = slices.DeleteFunc(st.Apps, func(a SavedApp) bool { return refused[a.Label] })
	rep.Apps = len(st.Apps) - len(rep.Waiting)
	for i := range st.Browsers {
		st.Browsers[i].drop(left[i])
		rep.TabsLeft += len(left[i])
	}
	st.Browsers = slices.DeleteFunc(st.Browsers, func(b SavedBrowser) bool { return len(b.Windows) == 0 })
	rep.Tabs = st.tabs()
	m.replace(st)
	if len(st.Apps)+len(st.Browsers) > 0 {
		rep.Stash = st.ID
	}
	if m.OnTidied != nil && rep.Apps+rep.Tabs > 0 {
		m.OnTidied(rep.Apps, rep.Tabs)
	}
	return rep, nil
}

func (m *Module) browserApp(ctx context.Context, name, label string, open []modes.OpenApp) SavedApp {
	a := SavedApp{Name: name, Label: label}
	for _, o := range open {
		if o.Name == name {
			a.Label, a.Exe = o.Label, o.Exe
		}
	}
	a.StartID = m.deps.Apps.StartID(ctx, modes.Program{Name: name, Label: a.Label})
	return a
}

// replace met à jour un rangement ; vide, il disparaît de la liste.
func (m *Module) replace(st Stash) {
	m.mu.Lock()
	defer m.mu.Unlock()
	i := slices.IndexFunc(m.data.Stashes, func(s Stash) bool { return s.ID == st.ID })
	if i < 0 {
		return
	}
	list := slices.Clone(m.data.Stashes)
	if len(st.Apps)+len(st.Browsers) == 0 {
		list = slices.Delete(list, i, i+1)
	} else {
		list[i] = st
	}
	// Un rangement jamais rouvert n'est jamais effacé tout seul.
	opened := 0
	m.data.Stashes = slices.DeleteFunc(list, func(s Stash) bool {
		if s.OpenedAt != nil {
			opened++
		}
		return s.OpenedAt != nil && opened > keepOld
	})
	if err := m.saveLocked(); err != nil {
		log.Printf("tidy.json : %v", err)
	}
}

// pick prépare la mise de côté des onglets choisis, dans l'ordre et par fenêtre.
func pick(g TabGroup, ids []int) (SavedBrowser, []int) {
	b := SavedBrowser{Client: g.Client}
	var kept []int
	window := 0
	for _, t := range g.Tabs {
		if !slices.Contains(ids, t.ID) {
			continue
		}
		if len(b.Windows) == 0 || t.Window != window {
			b.Windows = append(b.Windows, nil)
			window = t.Window
		}
		last := len(b.Windows) - 1
		b.Windows[last] = append(b.Windows[last], SavedTab{URL: t.URL, Title: t.Title, Pinned: t.Pinned})
		kept = append(kept, t.ID)
	}
	b.ids = kept
	return b, kept
}

// Reopened : ce que « Tout rouvrir » a rouvert.
type Reopened struct {
	Apps   int      `json:"apps"`
	Tabs   int      `json:"tabs"`
	Failed []string `json:"failed"`
}

var errGone = errors.New("ce rangement n'existe plus")

func (m *Module) Reopen(ctx context.Context, id string) (Reopened, error) {
	rep := Reopened{Failed: []string{}}
	if !m.run.TryLock() {
		return rep, errBusy
	}
	defer m.run.Unlock()
	all := m.stashes()
	i := slices.IndexFunc(all, func(s Stash) bool { return s.ID == id })
	if i < 0 {
		return rep, errGone
	}
	st := all[i]
	for _, a := range st.Apps {
		if err := m.deps.Apps.OpenAgain(a.StartID, a.Exe); err != nil {
			log.Printf("tidy : %s : %v", a.Name, err)
			rep.Failed = append(rep.Failed, a.Label)
			continue
		}
		rep.Apps++
	}
	for _, b := range st.Browsers {
		n := m.reopenTabs(ctx, b)
		rep.Tabs += n
		if missing := b.count() - n; missing > 0 {
			rep.Failed = append(rep.Failed, text.Count(missing, "%d onglet(s) de ")+b.Label)
		}
	}
	if rep.Apps+rep.Tabs > 0 {
		now := time.Now().UTC()
		st.OpenedAt = &now
		m.replace(st)
	}
	return rep, nil
}

// reopenTabs passe par l'extension du même navigateur, qui rend les fenêtres et les onglets
// épinglés. Sinon, chaque adresse s'ouvre dans le navigateur par défaut.
func (m *Module) reopenTabs(ctx context.Context, b SavedBrowser) int {
	client := m.link.find(b.Client, b.Name)
	if client == "" && m.deps.Apps.OpenAgain(b.StartID, b.Exe) == nil {
		for end := time.Now().Add(m.wake); client == "" && time.Now().Before(end); time.Sleep(m.poll) {
			client = m.link.find(b.Client, b.Name)
		}
	}
	if client != "" {
		if n, err := m.link.openTabs(ctx, client, b.Windows); err == nil {
			return n
		}
	}
	n := 0
	for _, w := range b.Windows {
		for _, t := range w {
			if webURL(t.URL) && m.deps.OpenURL(t.URL) == nil {
				n++
				time.Sleep(m.poll) // laisser le navigateur s'ouvrir une seule fois
			}
		}
	}
	return n
}

func (m *Module) forget(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	before := m.data.Stashes
	m.data.Stashes = slices.DeleteFunc(slices.Clone(before), func(s Stash) bool { return s.ID == id })
	if len(m.data.Stashes) == len(before) {
		return errGone
	}
	return m.saveLocked()
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	onPC := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if !m.deps.Apps.Available() {
				httpx.Error(w, http.StatusNotImplemented, "« Tout ranger » fonctionne sur un PC Windows")
				return
			}
			h(w, r)
		}
	}
	fail := func(w http.ResponseWriter, err error) {
		code := http.StatusBadGateway
		switch {
		case errors.Is(err, errBusy):
			code = http.StatusConflict
		case errors.Is(err, errNothing):
			code = http.StatusBadRequest
		case errors.Is(err, errGone), errors.Is(err, errNoPairing):
			code = http.StatusNotFound
		}
		httpx.Error(w, code, err.Error())
	}
	add("GET /api/tidy", func(w http.ResponseWriter, r *http.Request) {
		ov, err := m.Overview(r.Context())
		if err != nil {
			log.Printf("tidy : %v", err)
			fail(w, errors.New("Windows n'a pas donné la liste de tes applis"))
			return
		}
		httpx.JSON(w, ov)
	})
	add("POST /api/tidy", onPC(func(w http.ResponseWriter, r *http.Request) {
		var in Request
		if !httpx.Decode(w, r, 256<<10, &in) {
			return
		}
		// WithoutCancel : si la page de Hune se ferme en route, le rangement va au bout.
		rep, err := m.Tidy(context.WithoutCancel(r.Context()), in)
		if err != nil {
			fail(w, err)
			return
		}
		httpx.JSON(w, rep)
	}))
	add("POST /api/tidy/stashes/{id}/open", onPC(func(w http.ResponseWriter, r *http.Request) {
		rep, err := m.Reopen(context.WithoutCancel(r.Context()), r.PathValue("id"))
		if err != nil {
			fail(w, err)
			return
		}
		httpx.JSON(w, rep)
	}))
	add("DELETE /api/tidy/stashes/{id}", func(w http.ResponseWriter, r *http.Request) {
		if err := m.forget(r.PathValue("id")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Répond à une extension de boutique qui demande à se brancher.
	add("POST /api/tidy/pairing/{id}", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Accept bool `json:"accept"`
		}
		if !httpx.Decode(w, r, 256, &in) {
			return
		}
		if err := m.link.decide(r.PathValue("id"), in.Accept); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Prépare le dossier de l'extension et l'ouvre : il reste à le glisser dans le navigateur.
	add("POST /api/tidy/extension", onPC(func(w http.ResponseWriter, r *http.Request) {
		err := m.link.install()
		if err == nil {
			err = openFolder(m.link.dir)
		}
		if err != nil {
			log.Printf("tidy : %v", err)
			fail(w, errors.New("impossible de préparer le dossier de l'extension"))
			return
		}
		httpx.JSON(w, map[string]string{"folder": m.link.dir})
	}))
}
