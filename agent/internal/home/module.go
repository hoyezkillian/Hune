package home

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// MetricsSource : le collecteur du package system.
type MetricsSource interface {
	Metrics() system.Metrics
}

// Module réunit les morceaux de HUNE Network et déclare ses routes d'API.
type Module struct {
	// OnBackup est appelé après chaque sauvegarde réussie. Optionnel, à poser avant Run.
	OnBackup func()

	Procs   *ProcSampler
	Backups *Backups
	metrics MetricsSource
	emit    func([]security.Event) // historique + alertes Discord
	watcher Watcher
}

// New prépare le module. emit reçoit les événements (surcharge, disque plein, sauvegarde).
func New(metrics MetricsSource, backupsFile string, emit func([]security.Event)) (*Module, error) {
	m := &Module{Procs: NewProcSampler(5*time.Second, 8), metrics: metrics, emit: emit}
	b, err := OpenBackups(backupsFile, m.backupDone)
	m.Backups = b
	return m, err
}

// Run fait tourner les mesures des processus, la surveillance et le planning des sauvegardes.
func (m *Module) Run(ctx context.Context) {
	go m.Procs.Run(ctx, func() string { return m.metrics.Metrics().MachineID })
	go m.Backups.Schedule(ctx)
	t := time.NewTicker(30 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		if evs := m.watcher.Check(m.metrics.Metrics(), time.Now()); len(evs) > 0 && m.emit != nil {
			m.emit(evs)
		}
	}
}

func (m *Module) backupDone(j Job) {
	if j.LastStatus == "success" && m.OnBackup != nil {
		m.OnBackup()
	}
	if m.emit == nil {
		return
	}
	id := m.metrics.Metrics().MachineID
	ev := security.Event{ID: fmt.Sprintf("backup-%s-%d", j.ID, j.LastRun.Unix()), Time: time.Now().UTC(), Kind: "backup", MachineID: id}
	if j.LastStatus == "success" {
		ev.Severity, ev.Message = "ok", fmt.Sprintf("Sauvegarde « %s » réussie (%s)", j.Name, j.LastFile)
	} else {
		ev.Severity, ev.Message = "critical", fmt.Sprintf("Sauvegarde « %s » échouée : %s", j.Name, j.LastError)
	}
	m.emit([]security.Event{ev})
}

// Overview : ce que renvoie GET /api/home.
type Overview struct {
	Processes  Top        `json:"processes"`
	Thresholds Thresholds `json:"thresholds"`
	Backups    []Job      `json:"backups"`
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/home", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, Overview{Processes: m.Procs.Top(), Thresholds: DefaultThresholds(), Backups: m.Backups.List()})
	})
	add("POST /api/home/backups", func(w http.ResponseWriter, r *http.Request) {
		var in JobInput
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		j, err := m.Backups.Add(in)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		w.WriteHeader(http.StatusCreated)
		httpx.JSON(w, j)
	})
	add("DELETE /api/home/backups/{id}", func(w http.ResponseWriter, r *http.Request) {
		if !m.Backups.Remove(r.PathValue("id")) {
			httpx.Error(w, http.StatusNotFound, "unknown backup")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/home/backups/{id}/run", func(w http.ResponseWriter, r *http.Request) {
		// context.Background : la sauvegarde continue même si la page est fermée
		ok, err := m.Backups.Start(context.WithoutCancel(r.Context()), r.PathValue("id"))
		switch {
		case !ok:
			httpx.Error(w, http.StatusNotFound, "unknown backup")
		case errors.Is(err, ErrBusy):
			httpx.Error(w, http.StatusConflict, "déjà en cours")
		default:
			w.WriteHeader(http.StatusAccepted)
		}
	})
}
