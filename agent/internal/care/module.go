// Package care : page « Mon PC » (Nettoyer mon PC, Pourquoi mon PC rame ?).
//
// Règles de sécurité du nettoyage :
//   - rien n'est supprimé sans un clic : la recherche ne fait que lire ;
//   - l'interface n'envoie jamais de chemin, seulement les identifiants de la dernière recherche ;
//   - les fichiers personnels (téléchargements, doublons) vont dans la corbeille, jamais
//     directement à la poubelle ; un fichier modifié depuis la recherche est laissé en place ;
//   - il reste toujours au moins un exemplaire d'un fichier en double.
package care

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// App : un programme en cours, toutes ses copies regroupées.
type App struct {
	Name       string
	CPUPercent float64
	RAMMB      float64
}

// Deps : ce que la page demande aux autres modules (branché dans cmd/hune/care.go).
type Deps struct {
	Metrics   func() system.Metrics
	Hardware  func() system.Hardware
	Uptime    func() uint64 // secondes depuis le dernier démarrage
	Apps      func() []App
	Protected func(name string) bool                                 // programmes à ne jamais fermer
	Game      func(ctx context.Context) (name string, exes []string) // jeu en cours, sinon ""
	ForceStop func(ctx context.Context, names []string) (int, error)
}

// Module sert GET /api/care et les actions de la page.
type Module struct {
	deps Deps
	dirs func() dirs

	mu       sync.Mutex
	scan     Scan
	cleaning bool
}

func New(deps Deps) *Module {
	return &Module{deps: deps, dirs: userDirs, scan: Scan{State: "idle", Downloads: []Item{}, Duplicates: []Group{}}}
}

var errBusy = errors.New("une recherche ou un nettoyage est déjà en cours")

// Overview : ce que renvoie GET /api/care.
type Overview struct {
	Scan Scan `json:"scan"`
	Bin  Bin  `json:"bin"`
}

// Bin : la corbeille. Supported = false quand Hune ne sait pas la mesurer (Linux, Mac).
type Bin struct {
	Supported bool  `json:"supported"`
	Count     int64 `json:"count"`
	Bytes     int64 `json:"bytes"`
}

func (m *Module) snapshot() Scan {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.scan
}

// startScan lance la recherche en tâche de fond ; la page suit l'avancement par GET /api/care.
func (m *Module) startScan() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.scan.State == "running" || m.cleaning {
		return errBusy
	}
	m.scan = Scan{State: "running", Step: "Recherche des fichiers temporaires", Downloads: []Item{}, Duplicates: []Group{}}
	go func() {
		result := runScan(m.dirs(), time.Now(), func(step string) {
			m.mu.Lock()
			m.scan.Step = step
			m.mu.Unlock()
		})
		m.mu.Lock()
		m.scan = result
		m.mu.Unlock()
	}()
	return nil
}

// settingsPages : les seules pages des Paramètres de Windows que Hune ouvre. La page web
// envoie un nom de cette liste, jamais une adresse.
var settingsPages = map[string]string{
	"update":     "ms-settings:windowsupdate",
	"printers":   "ms-settings:printers",
	"microphone": "ms-settings:privacy-microphone",
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/care", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, Overview{Scan: m.snapshot(), Bin: binInfo()})
	})
	add("POST /api/care/scan", func(w http.ResponseWriter, r *http.Request) {
		if err := m.startScan(); err != nil {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})
	add("POST /api/care/clean", func(w http.ResponseWriter, r *http.Request) {
		var in CleanInput
		if !httpx.Decode(w, r, 1<<20, &in) {
			return
		}
		res, err := m.clean(in)
		if err != nil {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		httpx.JSON(w, res)
	})
	add("POST /api/care/open-bin", func(w http.ResponseWriter, r *http.Request) {
		if err := openBin(); err != nil {
			httpx.Error(w, http.StatusNotImplemented, "La corbeille n’a pas pu s’ouvrir : passe par son icône sur le bureau.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/care/empty-bin", func(w http.ResponseWriter, r *http.Request) {
		if err := emptyBin(); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "La corbeille n’a pas pu être vidée : "+err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("GET /api/care/diagnosis", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.diagnose(r.Context()))
	})
	add("POST /api/care/close", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Name  string `json:"name"`
			Force bool   `json:"force"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		closed, err := m.closeApp(r.Context(), in.Name, in.Force)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, map[string]bool{"closed": closed})
	})
	add("POST /api/care/restart", func(w http.ResponseWriter, r *http.Request) {
		if err := restartPC(); err != nil {
			httpx.Error(w, http.StatusNotImplemented, "Redémarrage impossible d’ici : passe par le menu de ton système.")
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})
	add("POST /api/care/shutdown", func(w http.ResponseWriter, r *http.Request) {
		if err := shutdownPC(); err != nil {
			httpx.Error(w, http.StatusNotImplemented, "Hune ne peut pas éteindre ce PC : passe par le menu de ton système.")
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})
	add("POST /api/care/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Page string `json:"page"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		uri, ok := settingsPages[in.Page]
		if !ok {
			httpx.Error(w, http.StatusBadRequest, "Cette page des paramètres n’est pas connue de Hune.")
			return
		}
		if err := openSettings(uri); err != nil {
			httpx.Error(w, http.StatusNotImplemented, "Les paramètres de Windows n’ont pas pu s’ouvrir : passe par le menu Démarrer.")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
