// Package modes : les modes en un clic (Jeu, Travail, Soirée). Chaque mode ouvre des
// applis ou des sites, et en ferme d'autres. Tout est choisi par l'utilisateur :
// tant qu'un mode n'est pas réglé, il ne fait rien.
//
// Fermer se fait en douceur, comme un clic sur la croix : un logiciel qui a un travail non
// enregistré pose sa question, et Hune ne le force jamais (voir run.go).
package modes

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// IDs : les modes proposés, dans l'ordre d'affichage. Leurs noms sont dans l'interface.
var IDs = []string{"game", "work", "evening"}

const maxItems = 20 // par liste : au-delà, ce n'est plus « un clic », c'est une erreur

// Item : une chose à ouvrir. Une appli du menu Démarrer (ID) ou un site (URL).
type Item struct {
	Kind string `json:"kind"` // app ou site
	ID   string `json:"id"`   // identifiant du menu Démarrer, ou adresse du site
	Name string `json:"name"`
}

// Program : un programme à fermer, repéré par le nom de son processus (sans .exe).
type Program struct {
	Name  string `json:"name"`  // chrome
	Label string `json:"label"` // Google Chrome
}

type Mode struct {
	ID         string    `json:"id"`
	Open       []Item    `json:"open"`
	Close      []Program `json:"close"`
	Configured bool      `json:"configured"`
}

type Last struct {
	Mode string    `json:"mode"`
	At   time.Time `json:"at"`
}

type Overview struct {
	Available bool   `json:"available"` // faux ailleurs que sous Windows
	Modes     []Mode `json:"modes"`
	Last      *Last  `json:"last"`
}

// Running : un programme ouvert en ce moment, proposé à la fermeture.
type Running struct {
	Program
	Windowed bool `json:"windowed"` // une fenêtre est ouverte (sinon : en arrière-plan)
}

// Choices : ce que l'on peut mettre dans un mode, avec une proposition de départ par mode.
type Choices struct {
	Apps        []App           `json:"apps"`
	Running     []Running       `json:"running"`
	Suggestions map[string]Mode `json:"suggestions"`
}

type file struct {
	Modes map[string]Mode `json:"modes"`
	Last  *Last           `json:"last"`
}

type Module struct {
	path string
	desk desktop

	// OnDone reçoit ce qui est arrivé à chaque appli, après un mode ou une demande. Optionnel.
	OnDone func([]Result)

	run  sync.Mutex // un seul mode à la fois
	mu   sync.Mutex
	data file

	appsMu  sync.Mutex
	apps    []App
	appsAt  time.Time
	reading *appsRead // nil : aucune lecture en cours

	// attente avant de juger qu'un programme ne se ferme pas (raccourcie dans les tests)
	grace, poll time.Duration
}

// New lit modes.json. openURL ouvre un site dans le navigateur par défaut.
func New(path string, openURL func(string) error) *Module {
	return newModule(path, newDesktop(openURL))
}

func newModule(path string, d desktop) *Module {
	m := &Module{path: path, desk: d, grace: 8 * time.Second, poll: 300 * time.Millisecond}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.data); err != nil {
			log.Printf("modes.json : %v", err)
		}
	}
	if m.data.Modes == nil {
		m.data.Modes = map[string]Mode{}
	}
	return m
}

func (m *Module) saveLocked() error {
	b, _ := json.MarshalIndent(m.data, "", "  ")
	return safefile.Write(m.path, b, 0o600)
}

func known(id string) bool {
	for _, x := range IDs {
		if x == id {
			return true
		}
	}
	return false
}

func (m *Module) mode(id string) Mode {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.modeLocked(id)
}

func (m *Module) modeLocked(id string) Mode {
	md := m.data.Modes[id]
	md.ID = id
	md.Configured = len(md.Open)+len(md.Close) > 0
	if md.Open == nil {
		md.Open = []Item{}
	}
	if md.Close == nil {
		md.Close = []Program{}
	}
	return md
}

func (m *Module) Overview() Overview {
	m.mu.Lock()
	defer m.mu.Unlock()
	ov := Overview{Available: m.desk != nil, Modes: []Mode{}, Last: m.data.Last}
	for _, id := range IDs {
		ov.Modes = append(ov.Modes, m.modeLocked(id))
	}
	return ov
}

const (
	appsFresh   = 5 * time.Minute  // au-delà, on relit le menu Démarrer
	appsTimeout = 90 * time.Second // large : un PC lent qui vient de s'allumer
)

// appsRead : une lecture du menu Démarrer en cours, partagée par tous ceux qui l'attendent.
type appsRead struct {
	done chan struct{}
	err  error
}

// Warm lit la liste des applis d'avance, pour qu'elle soit prête quand on ouvre la page.
func (m *Module) Warm(ctx context.Context) {
	if m.desk == nil {
		return
	}
	if _, err := m.listApps(ctx); err != nil && ctx.Err() == nil {
		log.Printf("modes : %v", err)
	}
}

// listApps donne la liste gardée en mémoire, même un peu vieille : elle est alors relue
// derrière, sans faire attendre. La toute première fois seulement, on attend Windows.
// La lecture continue si la page se ferme : elle servira au prochain essai.
func (m *Module) listApps(ctx context.Context) ([]App, error) {
	m.appsMu.Lock()
	apps, r := m.apps, m.reading
	if r == nil && (len(apps) == 0 || time.Since(m.appsAt) >= appsFresh) {
		r = &appsRead{done: make(chan struct{})}
		m.reading = r
		go m.readApps(r)
	}
	m.appsMu.Unlock()
	if len(apps) > 0 {
		return apps, nil
	}
	select {
	case <-r.done:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if r.err != nil {
		return nil, r.err
	}
	m.appsMu.Lock()
	defer m.appsMu.Unlock()
	return m.apps, nil
}

func (m *Module) readApps(r *appsRead) {
	ctx, cancel := context.WithTimeout(context.Background(), appsTimeout)
	defer cancel()
	raw, err := m.desk.Apps(ctx)
	if err == nil && len(raw) == 0 { // le menu Démarrer n'est jamais vide : Windows n'est pas prêt
		err = errors.New("menu Démarrer vide")
	}
	m.appsMu.Lock()
	defer m.appsMu.Unlock()
	if err == nil {
		m.apps, m.appsAt = cleanApps(raw), time.Now()
	}
	r.err = err
	m.reading = nil
	close(r.done)
}

func (m *Module) Choices(ctx context.Context) (Choices, error) {
	apps, err := m.listApps(ctx)
	if err != nil {
		return Choices{}, err
	}
	procs, err := m.desk.Procs(ctx)
	if err != nil {
		return Choices{}, err
	}
	c := Choices{Apps: apps, Running: m.running(procs), Suggestions: map[string]Mode{}}
	for _, id := range IDs {
		c.Suggestions[id] = suggest(id, apps, c.Running)
	}
	return c, nil
}

// running regroupe les processus par programme (Chrome en a des dizaines).
func (m *Module) running(procs []Proc) []Running {
	byName := map[string]*Running{}
	for _, p := range procs {
		n := baseName(p.Name)
		if n == "" || isProtected(n) {
			continue
		}
		r := byName[n]
		if r == nil {
			r = &Running{Program: Program{Name: n, Label: m.label(p)}}
			byName[n] = r
		}
		r.Windowed = r.Windowed || p.Windowed
	}
	out := make([]Running, 0, len(byName))
	for _, r := range byName {
		out = append(out, *r)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Windowed != out[j].Windowed {
			return out[i].Windowed
		}
		return strings.ToLower(out[i].Label) < strings.ToLower(out[j].Label)
	})
	return out
}

func (m *Module) label(p Proc) string {
	if l := strings.TrimSpace(m.desk.Label(p.Exe)); l != "" && len([]rune(l)) <= 60 {
		return l
	}
	n := strings.TrimSuffix(strings.TrimSuffix(p.Name, ".exe"), ".EXE")
	return strings.ToUpper(n[:1]) + n[1:]
}

// check vérifie un mode envoyé par la page. Les applis viennent forcément du menu Démarrer
// (ou étaient déjà enregistrées) : la page ne peut pas faire lancer un fichier quelconque.
func (m *Module) check(ctx context.Context, id string, in Mode) (Mode, error) {
	if len(in.Open) > maxItems || len(in.Close) > maxItems {
		return Mode{}, errors.New("20 applis au maximum par liste")
	}
	out := Mode{ID: id, Open: []Item{}, Close: []Program{}}

	allowed := map[string]string{}
	for _, it := range m.mode(id).Open {
		if it.Kind == "app" {
			allowed[it.ID] = it.Name
		}
	}
	missing := false
	for _, it := range in.Open {
		missing = missing || (it.Kind == "app" && allowed[it.ID] == "")
	}
	if missing {
		apps, err := m.listApps(ctx)
		if err != nil {
			return Mode{}, err
		}
		for _, a := range apps {
			allowed[a.ID] = a.Name
		}
	}

	seen := map[string]bool{}
	for _, it := range in.Open {
		switch it.Kind {
		case "app":
			name := allowed[it.ID]
			if name == "" {
				return Mode{}, errors.New("« " + it.Name + " » n'est plus installé sur ce PC")
			}
			it.Name = name
		case "site":
			u, host, err := siteURL(it.ID)
			if err != nil {
				return Mode{}, err
			}
			it.ID, it.Name = u, host
		default:
			return Mode{}, errors.New("choix inconnu")
		}
		if !seen[it.ID] {
			seen[it.ID] = true
			out.Open = append(out.Open, it)
		}
	}

	names := map[string]bool{}
	for _, p := range in.Close {
		n := baseName(p.Name)
		if n == "" || len(n) > 120 || strings.ContainsAny(n, `/\`) || names[n] {
			continue
		}
		if isProtected(n) {
			return Mode{}, errors.New("« " + n + " » ne peut pas être fermé par un mode")
		}
		names[n] = true
		label := strings.TrimSpace(p.Label)
		if label == "" || len([]rune(label)) > 60 {
			label = n
		}
		p = Program{Name: n, Label: label}
		for _, it := range out.Open {
			if it.Kind == "app" && sameApp(it, p) {
				return Mode{}, errors.New("« " + it.Name + " » est à la fois dans « Ouvrir » et dans « Fermer »")
			}
		}
		out.Close = append(out.Close, p)
	}
	return out, nil
}

// siteURL accepte « netflix.com » comme « https://www.netflix.com/browse ».
func siteURL(raw string) (full, host string, err error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || len(raw) > 2048 || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || !strings.Contains(u.Hostname(), ".") || strings.ContainsAny(raw, " \"") {
		return "", "", errors.New("adresse de site invalide (par exemple : netflix.com)")
	}
	return u.String(), strings.TrimPrefix(u.Hostname(), "www."), nil
}

var (
	ErrNotSet = errors.New("choisis d'abord les applis de ce mode")
	ErrBusy   = errors.New("un mode est déjà en train de se lancer")
)

// Start lance un mode, depuis la page ou depuis un raccourci.
func (m *Module) Start(ctx context.Context, id string) ([]Result, error) {
	md := m.mode(id)
	if m.desk == nil || !md.Configured {
		return nil, ErrNotSet
	}
	if !m.run.TryLock() {
		return nil, ErrBusy
	}
	defer m.run.Unlock()
	// WithoutCancel : si le mode ferme le navigateur qui affiche Hune, il va quand même au bout.
	res, err := m.apply(context.WithoutCancel(ctx), md)
	if err != nil {
		log.Printf("modes : %v", err)
		return nil, errors.New("impossible de lire les programmes ouverts")
	}
	if m.OnDone != nil {
		m.OnDone(res)
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.data.Last = &Last{Mode: id, At: time.Now().UTC()}
	if err := m.saveLocked(); err != nil {
		log.Printf("modes.json : %v", err)
	}
	return res, nil
}

// once ouvre et ferme des applis tout de suite, avec les mêmes règles qu'un mode.
// Un programme protégé (Windows, OBS, Hune) est laissé ouvert et annoncé comme tel.
func (m *Module) once(ctx context.Context, in Mode) ([]Result, int, error) {
	spared := []Result{}
	ask := Mode{Open: in.Open}
	for _, p := range in.Close {
		if isProtected(baseName(p.Name)) {
			spared = append(spared, Result{Name: p.Label, Action: "spared"})
		} else {
			ask.Close = append(ask.Close, p)
		}
	}
	md, err := m.check(ctx, "", ask)
	if err != nil {
		return nil, http.StatusBadRequest, err
	}
	if !m.run.TryLock() {
		return nil, http.StatusConflict, ErrBusy
	}
	defer m.run.Unlock()
	res, err := m.apply(context.WithoutCancel(ctx), md)
	if err != nil {
		log.Printf("modes : %v", err)
		return nil, http.StatusBadGateway, errors.New("impossible de lire les programmes ouverts")
	}
	if m.OnDone != nil {
		m.OnDone(res)
	}
	return append(res, spared...), http.StatusOK, nil
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/modes", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview())
	})
	// Les autres routes agissent sur le PC : inutiles sur un serveur sans bureau.
	onPC := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if m.desk == nil {
				httpx.Error(w, http.StatusNotImplemented, "les modes fonctionnent sur un PC Windows")
				return
			}
			h(w, r)
		}
	}
	add("GET /api/modes/choices", onPC(func(w http.ResponseWriter, r *http.Request) {
		c, err := m.Choices(r.Context())
		if err != nil {
			log.Printf("modes : %v", err)
			httpx.Error(w, http.StatusBadGateway, "Windows n'a pas donné la liste de tes applis. Réessaie dans un instant.")
			return
		}
		httpx.JSON(w, c)
	}))
	add("PUT /api/modes/{id}", onPC(func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if !known(id) {
			httpx.Error(w, http.StatusNotFound, "mode inconnu")
			return
		}
		var in Mode
		if !httpx.Decode(w, r, 64<<10, &in) {
			return
		}
		md, err := m.check(r.Context(), id, in)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		m.data.Modes[id] = md
		if err := m.saveLocked(); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer")
			return
		}
		httpx.JSON(w, m.modeLocked(id))
	}))
	// Une demande tapée dans la recherche (« ferme Chrome, ouvre Spotify ») : rien n'est enregistré.
	add("POST /api/modes/once", onPC(func(w http.ResponseWriter, r *http.Request) {
		var in Mode
		if !httpx.Decode(w, r, 64<<10, &in) {
			return
		}
		res, status, err := m.once(r.Context(), in)
		if err != nil {
			httpx.Error(w, status, err.Error())
			return
		}
		httpx.JSON(w, map[string]any{"results": res})
	}))
	add("POST /api/modes/{id}/run", onPC(func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		if !known(id) {
			httpx.Error(w, http.StatusNotFound, "mode inconnu")
			return
		}
		res, err := m.Start(r.Context(), id)
		switch {
		case errors.Is(err, ErrNotSet):
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		case errors.Is(err, ErrBusy):
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		case err != nil:
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, map[string]any{"results": res})
	}))
}
