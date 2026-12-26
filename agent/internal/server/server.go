// Package server lit l'état d'un serveur Linux à côté de celui du PC : processeur, mémoire, disques,
// services en panne. Coupé par défaut : sans serveur relié, rien n'est lancé et rien ne s'affiche.
//
//	link.go : relier le serveur par SSH, avec une clé qui ne sait faire que lire
//	read.sh : ce que le serveur lance, toutes les 5 s
//	read.go : ces relevés, dans la même forme que les mesures de ce PC (package system)
package server

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// machineID : fixe, pour qu'un serveur du même nom que ce PC ne prenne pas sa place.
const machineID = "server"

// config : server.json. Reste sur ce PC (transfer.leftOut) : chaque PC a sa propre clé.
type config struct {
	Enabled bool   `json:"enabled"`
	Address string `json:"address"` // hôte:port
	User    string `json:"user"`
	Name    string `json:"name"` // dernier nom lu, pour le montrer même éteint
	OS      string `json:"os"`
	// Host : l'identité du serveur, vue la première fois.
	Host       string `json:"host"`
	PrivateKey string `json:"privateKey"`
}

// State : GET /api/server. Jamais la clé.
type State struct {
	Linked  bool   `json:"linked"`
	Enabled bool   `json:"enabled"`
	Address string `json:"address"`
	User    string `json:"user"`
	Name    string `json:"name"`
	Status  string `json:"status"` // off, connecting, online ou offline
	Error   string `json:"error"`
}

type Module struct {
	path string
	// linking : une liaison à la fois, sans bloquer la lecture de l'état.
	linking sync.Mutex

	mu      sync.Mutex
	cfg     config
	status  string
	err     error
	reader  *reader
	base    context.Context
	stop    context.CancelFunc // arrête la lecture en cours
	stopped chan struct{}
}

func New(path string) (*Module, error) {
	m := &Module{path: path, status: "off", reader: newReader(), base: context.Background()}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return m, nil
	}
	if err == nil {
		err = json.Unmarshal(b, &m.cfg)
	}
	return m, err
}

// Run commence la lecture si un serveur est relié et affiché.
func (m *Module) Run(ctx context.Context) {
	m.mu.Lock()
	m.base = ctx
	m.start()
	m.mu.Unlock()
}

// start lance la lecture, s'il y a de quoi. Appelé avec le verrou.
func (m *Module) start() {
	if !m.cfg.Enabled || m.cfg.PrivateKey == "" || m.stop != nil {
		return
	}
	ctx, stop := context.WithCancel(m.base)
	m.stop, m.stopped = stop, make(chan struct{})
	m.status, m.err, m.reader = "connecting", nil, newReader()
	go m.loop(ctx, m.cfg, m.stopped)
}

// halt arrête la lecture et attend qu'elle soit finie. Appelé sans le verrou.
func (m *Module) halt() {
	m.mu.Lock()
	stop, stopped := m.stop, m.stopped
	m.stop, m.stopped = nil, nil
	m.mu.Unlock()
	if stop == nil {
		return
	}
	stop()
	<-stopped
	m.mu.Lock()
	m.status, m.err = "off", nil
	m.mu.Unlock()
}

// waits : temps avant de réessayer. Un serveur éteint, ou un PC loin de la maison, ne coûte presque rien.
var waits = []time.Duration{2 * time.Second, 5 * time.Second, 15 * time.Second, 30 * time.Second, time.Minute}

func (m *Module) loop(ctx context.Context, cfg config, stopped chan struct{}) {
	defer close(stopped)
	for try := 0; ; try++ {
		err := follow(ctx, cfg, func(parts map[string][]string) error {
			m.mu.Lock()
			defer m.mu.Unlock()
			if m.reader.add(parts, time.Now()) {
				m.status, m.err, try = "online", nil, 0
				m.keepName()
			}
			return nil
		})
		if ctx.Err() != nil {
			return
		}
		m.mu.Lock()
		m.status, m.err = "offline", err
		m.reader.restart()
		m.mu.Unlock()
		wait := waits[min(try, len(waits)-1)]
		// Clé retirée ou identité changée : insister ne sert à rien, et remplirait le journal du serveur.
		if errors.Is(err, errRefused) || errors.Is(err, errChanged) || errors.Is(err, errKeyGone) {
			wait = 15 * time.Minute
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

// keepName retient le nom du serveur. Appelé avec le verrou.
func (m *Module) keepName() {
	if n := m.reader.machine; n.Name != m.cfg.Name || n.OS != m.cfg.OS {
		m.cfg.Name, m.cfg.OS = n.Name, n.OS
		if err := m.save(); err != nil {
			log.Printf("serveur : %v", err)
		}
	}
}

func (m *Module) save() error {
	b, err := json.MarshalIndent(m.cfg, "", "  ")
	if err != nil {
		return err
	}
	return safefile.Write(m.path, b, 0o600)
}

// Machine : le serveur, dans la liste des machines. false s'il n'y en a pas, ou pas encore de réponse.
func (m *Module) Machine() (system.Machine, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.status != "online" && m.status != "offline" {
		return system.Machine{}, false
	}
	out := m.reader.machine
	out.ID, out.IP, out.Online = machineID, host(m.cfg.Address), m.status == "online"
	if !out.Online { // éteint : un vieux « allumé depuis 3 j » serait faux
		out.UptimeSeconds, out.Server = 0, &system.ServerInfo{Failed: []string{}}
	}
	if out.Name == "" {
		out.Name = m.name()
	}
	if out.OS == "" {
		out.OS = m.cfg.OS
	}
	return out, true
}

// Metrics : ses mesures ; false s'il ne répond pas.
func (m *Module) Metrics() (system.Metrics, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.reader.metrics, m.status == "online"
}

func (m *Module) name() string {
	if m.cfg.Name != "" {
		return m.cfg.Name
	}
	return host(m.cfg.Address)
}

func host(addr string) string {
	h, p, err := net.SplitHostPort(addr)
	if err != nil {
		return addr
	}
	if p != "22" {
		return addr
	}
	return h
}

func (m *Module) state() State {
	m.mu.Lock()
	defer m.mu.Unlock()
	s := State{Linked: m.cfg.PrivateKey != "", Enabled: m.cfg.Enabled, Address: host(m.cfg.Address), User: m.cfg.User, Name: m.name(), Status: m.status}
	if m.err != nil {
		s.Error = m.err.Error()
		if errors.Is(m.err, errRefused) {
			s.Error = errKeyGone.Error()
		}
	}
	return s
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/server", func(w http.ResponseWriter, r *http.Request) { httpx.JSON(w, m.state()) })
	add("POST /api/server", m.handleLink)
	add("PUT /api/server", m.handleShow)
	add("DELETE /api/server", m.handleRemove)
}

// handleLink relie un serveur. 200 avec « fingerprint » : serveur jamais vu, la page demande l'accord
// puis renvoie la même demande avec cette empreinte.
func (m *Module) handleLink(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Address     string `json:"address"`
		User        string `json:"user"`
		Password    string `json:"password"`
		Fingerprint string `json:"fingerprint"`
	}
	if !httpx.Decode(w, r, 4<<10, &in) {
		return
	}
	if !m.linking.TryLock() {
		httpx.Error(w, http.StatusConflict, "Une liaison est déjà en cours.")
		return
	}
	defer m.linking.Unlock()
	if m.state().Linked {
		httpx.Error(w, http.StatusConflict, "Un serveur est déjà relié. Retire-le d’abord.")
		return
	}
	// La page peut être fermée en route : la liaison va au bout, pour ne pas laisser une clé inconnue de Hune.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 90*time.Second)
	defer cancel()
	cfg, err := link(ctx, in.Address, in.User, in.Password, in.Fingerprint)
	var unknown *unknownHost
	if errors.As(err, &unknown) {
		httpx.JSON(w, map[string]string{"fingerprint": unknown.fingerprint})
		return
	}
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, err.Error())
		return
	}
	m.mu.Lock()
	m.cfg = cfg
	err = m.save()
	if err == nil {
		m.start()
	} else {
		m.cfg = config{}
	}
	m.mu.Unlock()
	if err != nil {
		log.Printf("serveur : %v", err)
		_ = forget(ctx, cfg)
		httpx.Error(w, http.StatusInternalServerError, "Hune n’a pas pu enregistrer ce serveur.")
		return
	}
	httpx.JSON(w, map[string]string{"fingerprint": ""})
}

// handleShow affiche ou masque le serveur. Masqué, Hune ne s'y connecte plus ; il reste relié.
func (m *Module) handleShow(w http.ResponseWriter, r *http.Request) {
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
	m.linking.Lock()
	defer m.linking.Unlock()
	if !*in.Enabled {
		m.halt()
	}
	m.mu.Lock()
	m.cfg.Enabled = *in.Enabled && m.cfg.PrivateKey != ""
	err := m.save()
	m.start()
	m.mu.Unlock()
	if err != nil {
		log.Printf("serveur : %v", err)
		httpx.Error(w, http.StatusInternalServerError, "Hune n’a pas pu enregistrer ce réglage.")
		return
	}
	httpx.JSON(w, m.state())
}

// handleRemove oublie le serveur. keyLeft : il ne répondait pas, la clé de Hune y est encore.
func (m *Module) handleRemove(w http.ResponseWriter, r *http.Request) {
	m.linking.Lock()
	defer m.linking.Unlock()
	m.halt()
	m.mu.Lock()
	cfg := m.cfg
	m.mu.Unlock()
	left := false
	if cfg.PrivateKey != "" {
		err := forget(context.WithoutCancel(r.Context()), cfg)
		left = err != nil && !errors.Is(err, errRefused) // refusée : la clé n'y est déjà plus
	}
	if err := os.Remove(m.path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		log.Printf("serveur : %v", err)
		httpx.Error(w, http.StatusInternalServerError, "Hune n’a pas pu oublier ce serveur.")
		return
	}
	m.mu.Lock()
	m.cfg, m.reader = config{}, newReader()
	m.mu.Unlock()
	httpx.JSON(w, map[string]bool{"keyLeft": left})
}
