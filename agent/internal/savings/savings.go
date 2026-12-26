// Package savings : ce que Hune évite d'ouvrir. Il compte les actions vraiment faites dans
// Hune (une scène changée, une vidéo exportée…) et sait à la place de quelle appli ou de quel
// onglet chacune a été faite.
//
// Règles à garder, pour que les chiffres restent honnêtes :
//   - une action ne compte que si elle a réussi, jamais parce qu'une page a été ouverte ;
//   - une même appli (ou un même onglet) compte une seule fois par jour ;
//   - dans le doute, deux actions partagent la même appli : on préfère compter moins ;
//   - seuls le jour, le type d'action et un nombre sont gardés, sur ce PC : ni titre, ni nom.
package savings

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

const (
	App = "app"
	Tab = "tab"
)

// Action : une chose faite dans Hune. Instead est l'appli ou l'onglet qu'il aurait fallu ouvrir ;
// deux actions avec le même Instead ne comptent qu'une fois par jour.
type Action struct {
	Kind    string // App ou Tab
	Instead string
	Did     string // ce qui a été fait, affiché tel quel
}

// Actions : tout ce que Hune sait compter. Pour une nouvelle fonction : ajouter une ligne ici,
// puis une règle dans cmd/hune/savings.go (ou appeler Done quand le travail est fini).
var Actions = map[string]Action{
	"obs":            {App, "OBS", "scènes, son, live"},
	"volume":         {App, "Mélangeur de volume", "son réglé par appli"},
	"video-export":   {App, "Logiciel de montage", "vidéo montée et exportée"},
	"backup":         {App, "Logiciel de sauvegarde", "dossier sauvegardé"},
	"clean":          {App, "Nettoyage de disque", "place récupérée"},
	"slow":           {App, "Gestionnaire des tâches", "cause d’un PC lent cherchée"},
	"close-program":  {App, "Gestionnaire des tâches", "programme fermé"},
	"service":        {App, "Services Windows", "service relancé ou arrêté"},
	"firewall":       {App, "Pare-feu Windows", "protection réglée"},
	"achievements":   {App, "Steam", "succès consultés"},
	"note":           {App, "Bloc-notes", "note ou idée gardée"},
	"reminder":       {App, "Horloge", "rappel à l’heure"},
	"twitch-channel": {Tab, "Twitch", "titre et catégorie changés"},
	"twitch-chat":    {Tab, "Twitch", "chat suivi en live"},
	"plan":           {Tab, "Agenda en ligne", "live ajouté au planning"},
	"youtube-search": {Tab, "YouTube", "tuto cherché"},
	"tutorial":       {Tab, "Assistant IA", "tuto rédigé"},
	"deals":          {Tab, "Boutique Steam", "promos vérifiées"},
	"link-check":     {Tab, "Vérificateur de liens", "lien louche vérifié"},
	"vod-download":   {Tab, "Site de téléchargement", "vidéo téléchargée"},
	"video-link":     {Tab, "Site de téléchargement", "vidéo récupérée par son lien"},
	"compress":       {Tab, "Site de compression", "fichier allégé pour Discord"},
	"convert":        {Tab, "Site de conversion", "fichier converti"},
	"pdf":            {Tab, "Site de PDF", "PDF assemblé ou découpé"},
	"capture":        {App, "Outil de capture d’écran", "écran capturé"},
	"captions":       {Tab, "Site de sous-titres", "sous-titres créés"},
	"youtube-upload": {Tab, "YouTube Studio", "vidéo envoyée"},
	"tiktok-upload":  {Tab, "TikTok", "vidéo envoyée"},
}

// Ce que Hune a fermé pour l'utilisateur : compté à part, un par un.
const (
	closedApp = "closed-app"
	closedTab = "closed-tab"
)

const week = 7

const schema = `
CREATE TABLE IF NOT EXISTS done (
	day TEXT NOT NULL, action TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY (day, action)
);
`

// Saved : une appli ou un onglet évité sur la période.
type Saved struct {
	Name string   `json:"name"`
	Days int      `json:"days"` // nombre de jours où il a été évité : c'est ce qui compte
	Did  []string `json:"did"`
}

type Day struct {
	Day  string `json:"day"` // 2026-12-25, heure de ce PC
	Apps int    `json:"apps"`
	Tabs int    `json:"tabs"`
}

type Totals struct {
	Apps       int `json:"apps"`
	Tabs       int `json:"tabs"`
	ClosedApps int `json:"closedApps"`
	ClosedTabs int `json:"closedTabs"`
}

// Overview : GET /api/savings.
type Overview struct {
	Week  Totals  `json:"week"`  // les 7 derniers jours, aujourd'hui compris
	Total Totals  `json:"total"` // depuis Since
	Since string  `json:"since"` // premier jour compté, "" si rien encore
	Days  []Day   `json:"days"`  // 7 jours, du plus ancien à aujourd'hui
	Apps  []Saved `json:"apps"`
	Tabs  []Saved `json:"tabs"`
}

type Module struct {
	db  *sql.DB // nil si la base ne s'ouvre pas : rien n'est compté
	now func() time.Time
}

func New(dbPath string) (*Module, error) {
	m := &Module{now: time.Now}
	db, err := sqlitedb.Open(dbPath, schema)
	if err != nil {
		return m, err
	}
	m.db = db
	return m, nil
}

// Close referme la base (utile aux tests : Windows ne supprime pas un fichier ouvert).
func (m *Module) Close() error {
	if m.db == nil {
		return nil
	}
	return m.db.Close()
}

// Done compte une action réussie. Peut être appelé de partout, plusieurs fois par jour.
func (m *Module) Done(action string) {
	if _, ok := Actions[action]; !ok {
		log.Printf("compteur : action inconnue %q", action)
		return
	}
	m.add(action, 1)
}

// Closed compte ce que Hune vient de fermer pour l'utilisateur.
func (m *Module) Closed(apps, tabs int) {
	m.add(closedApp, apps)
	m.add(closedTab, tabs)
}

func (m *Module) add(action string, n int) {
	if m.db == nil || n <= 0 {
		return
	}
	if _, err := m.db.Exec(`INSERT INTO done (day, action, times) VALUES (?, ?, ?)
		ON CONFLICT(day, action) DO UPDATE SET times = times + excluded.times`, m.now().Format(time.DateOnly), action, n); err != nil {
		log.Printf("compteur : %v", err)
	}
}

func (m *Module) Overview(ctx context.Context) (Overview, error) {
	ov := Overview{Apps: []Saved{}, Tabs: []Saved{}}
	if m.db == nil {
		return ov, errors.New("la base du compteur ne s'ouvre pas")
	}
	index := map[string]int{}
	today := m.now()
	for i := week - 1; i >= 0; i-- {
		d := today.AddDate(0, 0, -i).Format(time.DateOnly)
		index[d] = len(ov.Days)
		ov.Days = append(ov.Days, Day{Day: d})
	}
	rows, err := m.db.QueryContext(ctx, `SELECT day, action, times FROM done ORDER BY day, action`)
	if err != nil {
		return ov, err
	}
	defer rows.Close()
	seen := map[string]bool{} // jour + appli : une fois par jour
	saved := map[Action]*Saved{}
	for rows.Next() {
		var day, id string
		var times int
		if err := rows.Scan(&day, &id, &times); err != nil {
			return ov, err
		}
		i, recent := index[day]
		if id == closedApp || id == closedTab {
			for _, t := range pick(&ov, recent) {
				if id == closedApp {
					t.ClosedApps += times
				} else {
					t.ClosedTabs += times
				}
			}
		} else if a, ok := Actions[id]; ok {
			key := day + "|" + a.Kind + "|" + a.Instead
			first := !seen[key]
			seen[key] = true
			if first {
				for _, t := range pick(&ov, recent) {
					if a.Kind == App {
						t.Apps++
					} else {
						t.Tabs++
					}
				}
			}
			if recent {
				if first && a.Kind == App {
					ov.Days[i].Apps++
				} else if first {
					ov.Days[i].Tabs++
				}
				k := Action{Kind: a.Kind, Instead: a.Instead}
				s := saved[k]
				if s == nil {
					s = &Saved{Name: i18n.T(a.Instead)}
					saved[k] = s
				}
				if first {
					s.Days++
				}
				if !slices.Contains(s.Did, a.Did) {
					s.Did = append(s.Did, a.Did)
				}
			}
		} else {
			continue // action d'une autre version de Hune
		}
		if ov.Since == "" {
			ov.Since = day
		}
	}
	for k, s := range saved {
		if k.Kind == App {
			ov.Apps = append(ov.Apps, *s)
		} else {
			ov.Tabs = append(ov.Tabs, *s)
		}
	}
	for _, l := range [][]Saved{ov.Apps, ov.Tabs} {
		slices.SortFunc(l, func(a, b Saved) int {
			if a.Days != b.Days {
				return b.Days - a.Days
			}
			return strings.Compare(a.Name, b.Name)
		})
	}
	return ov, rows.Err()
}

// pick : les totaux à augmenter pour ce jour-là.
func pick(ov *Overview, recent bool) []*Totals {
	if recent {
		return []*Totals{&ov.Total, &ov.Week}
	}
	return []*Totals{&ov.Total}
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/savings", func(w http.ResponseWriter, r *http.Request) {
		ov, err := m.Overview(r.Context())
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		httpx.JSON(w, ov)
	})
}
