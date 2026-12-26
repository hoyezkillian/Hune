package actions

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/netip"
	"os"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/elevate"
	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/procs"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
	"github.com/hoyezkillian/hune/agent/internal/security"
)

// Blocked : une adresse bloquée depuis Hune.
type Blocked struct {
	IP    string    `json:"ip"`
	Since time.Time `json:"since"`
}

// SecuritySource : le collecteur du module HUNE Security.
type SecuritySource interface {
	Report() security.Report
	Refresh(ctx context.Context)
}

// Module garde la liste des adresses bloquées (actions.json) et déclare les routes.
type Module struct {
	path string
	sec  SecuritySource
	emit func([]security.Event)

	// remplaçables dans les tests
	perform  func(ctx context.Context, kind, target string) error
	elevated func(args []string) (int, error)
	forbid   func() []netip.Addr // adresses à ne jamais bloquer : ce PC, la box, le DNS

	run sync.Mutex // une action à la fois (une seule fenêtre Windows)

	mu      sync.RWMutex
	blocked []Blocked
}

func New(path string, sec SecuritySource, emit func([]security.Event)) (*Module, error) {
	m := &Module{path: path, sec: sec, emit: emit, perform: Perform, forbid: vitalAddrs}
	if elevate.Supported() {
		m.elevated = elevate.Run
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return m, nil
	}
	if err != nil {
		return m, err
	}
	return m, json.Unmarshal(b, &m.blocked)
}

// Reapply remet les blocages après un redémarrage, sur les systèmes qui les oublient (iptables).
func (m *Module) Reapply(ctx context.Context) {
	if !blocksForgotten {
		return
	}
	for _, b := range m.List() {
		if err := m.perform(ctx, Block, b.IP); err != nil {
			log.Printf("blocage de %s : %v", b.IP, err)
		}
	}
}

func (m *Module) List() []Blocked {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return append([]Blocked{}, m.blocked...)
}

// IsBlocked sert au module HUNE Security : une adresse bloquée ne compte plus dans le score.
func (m *Module) IsBlocked(ip string) bool {
	a, err := netip.ParseAddr(ip)
	if err != nil {
		return false
	}
	s := a.Unmap().WithZone("").String()
	m.mu.RLock()
	defer m.mu.RUnlock()
	return slices.ContainsFunc(m.blocked, func(b Blocked) bool { return b.IP == s })
}

func (m *Module) setBlocked(ip string, on bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := slices.DeleteFunc(slices.Clone(m.blocked), func(b Blocked) bool { return b.IP == ip })
	if on {
		next = append([]Blocked{{IP: ip, Since: time.Now().UTC()}}, next...)
	}
	b, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return err
	}
	m.blocked = next
	return safefile.Write(m.path, b, 0o600)
}

// check vérifie la demande et renvoie la cible nettoyée. client : adresses du visiteur
// (accès à distance), pour ne pas se bloquer soi-même.
func (m *Module) check(kind, target string, client []netip.Addr) (string, error) {
	switch kind {
	case Block:
		ip, err := ParseIP(target)
		if err != nil {
			return "", err
		}
		if slices.Contains(client, ip) {
			return "", errors.New("c’est l’appareil avec lequel tu utilises Hune : le bloquer te couperait l’accès")
		}
		if slices.Contains(m.forbid(), ip) {
			return "", errors.New("c’est ton PC, ta box ou ton serveur DNS : le bloquer couperait ta connexion Internet")
		}
		return ip.String(), nil
	case Unblock:
		ip, err := ParseIP(target)
		if err != nil {
			return "", err
		}
		if !m.IsBlocked(ip.String()) {
			return "", errors.New("cette adresse n’est pas bloquée")
		}
		return ip.String(), nil
	case StartService, StopService:
		// Seulement les services suivis par HUNE Security, et dans le bon sens :
		// on n'arrête d'ici que ceux qui devraient l'être (ex. bureau à distance).
		for _, s := range m.sec.Report().Services.Items {
			if s.Name == target && (kind == StartService && s.Expected != "stopped" || kind == StopService && s.Expected == "stopped") {
				return target, nil
			}
		}
		return "", errors.New("ce service ne se règle pas depuis Hune")
	}
	return target, nil
}

// Do vérifie la demande, fait l'action (avec l'accord de Windows si besoin) et la note dans l'historique.
func (m *Module) Do(ctx context.Context, kind, target string, client []netip.Addr) (string, error) {
	target, err := m.check(kind, target, client)
	if err != nil {
		return "", err
	}
	m.run.Lock()
	defer m.run.Unlock()

	err = m.perform(ctx, kind, target)
	if errors.Is(err, ErrAdmin) && m.elevated != nil {
		code, runErr := m.elevated([]string{"-do", kind, "-target", target})
		if runErr != nil {
			return "", runErr
		}
		err = fromExit(code)
	}
	if err != nil {
		return "", err
	}

	msg := done(kind, target)
	switch kind {
	case Block, Unblock:
		if err := m.setBlocked(target, kind == Block); err != nil {
			log.Printf("actions.json : %v", err)
		}
		if fw := m.sec.Report().Protection.Firewall; kind == Block && len(fw) > 0 &&
			!slices.ContainsFunc(fw, func(f security.Firewall) bool { return f.Enabled }) {
			msg += " Attention : ton pare-feu est coupé, réactive-le pour que le blocage marche."
		}
	case OpenDefender:
		return msg, nil // rien n'a changé : pas de trace dans l'historique
	}
	m.sec.Refresh(ctx)
	if m.emit != nil {
		now := time.Now().UTC()
		ev := security.Event{ID: fmt.Sprintf("action-%s-%d", kind, now.UnixNano()), Time: now, Kind: "action", Severity: "ok",
			MachineID: m.sec.Report().MachineID, Message: msg}
		m.emit([]security.Event{ev})
	}
	return msg, nil
}

func done(kind, target string) string {
	switch kind {
	case Block:
		return "Adresse " + target + " bloquée."
	case Unblock:
		return "Adresse " + target + " débloquée."
	case CloseProgram:
		return "Programme " + target + " fermé."
	case StartService:
		return "Service " + target + " relancé."
	case StopService:
		return "Service " + target + " arrêté."
	case FirewallOn:
		return "Pare-feu réactivé (" + target + ")."
	}
	return "Sécurité Windows est ouverte sur ton PC."
}

// State : GET /api/actions.
type State struct {
	Blocked []Blocked `json:"blocked"`
	// Rights : "full" = déjà administrateur, "ask" = Windows demandera ton accord, "none" = impossible d'ici
	Rights    string   `json:"rights"`
	Protected []string `json:"protected"` // programmes que Hune ne ferme jamais
}

func (m *Module) state() State {
	r := "none"
	switch {
	case m.sec.Report().Elevated:
		r = "full"
	case m.elevated != nil:
		r = "ask"
	}
	return State{Blocked: m.List(), Rights: r, Protected: procs.System}
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/actions", func(w http.ResponseWriter, r *http.Request) { httpx.JSON(w, m.state()) })
	add("POST /api/actions", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Kind   string `json:"kind"`
			Target string `json:"target"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		// WithoutCancel : fermer la page ne coupe pas une action à moitié faite.
		msg, err := m.Do(context.WithoutCancel(r.Context()), in.Kind, in.Target, clientAddrs(r))
		switch {
		case err == nil:
			httpx.JSON(w, map[string]string{"message": msg})
		case errors.Is(err, elevate.ErrCancelled):
			httpx.Error(w, http.StatusConflict, "Rien n’a été changé : tu as répondu Non à Windows.")
		case errors.Is(err, ErrAdmin):
			httpx.Error(w, http.StatusForbidden, "Hune n’a pas les droits pour faire ça sur cette machine : il faut le lancer en administrateur.")
		default:
			log.Printf("action %s %q : %v", in.Kind, in.Target, err)
			httpx.Error(w, http.StatusBadRequest, sentence(err))
		}
	})
}

// sentence met une majuscule et un point, pour l'affichage.
func sentence(err error) string {
	r := []rune(err.Error())
	if len(r) == 0 {
		return "Action impossible."
	}
	return strings.ToUpper(string(r[:1])) + strings.TrimSuffix(string(r[1:]), ".") + "."
}

// clientAddrs : adresses d'où vient la demande. X-Forwarded-For peut être inventé par le
// visiteur, mais ici il ne sert qu'à refuser un blocage, jamais à en autoriser un.
func clientAddrs(r *http.Request) []netip.Addr {
	var out []netip.Addr
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	for _, s := range append(strings.Split(r.Header.Get("X-Forwarded-For"), ","), host) {
		if a, err := netip.ParseAddr(strings.TrimSpace(s)); err == nil {
			out = append(out, a.Unmap().WithZone(""))
		}
	}
	return out
}

// vitalAddrs : les adresses de ce PC, de la box (passerelle) et des serveurs DNS.
func vitalAddrs() []netip.Addr {
	names := gatewaysAndDNS()
	if own, err := net.InterfaceAddrs(); err == nil {
		for _, a := range own {
			if n, ok := a.(*net.IPNet); ok {
				names = append(names, n.IP.String())
			}
		}
	}
	var out []netip.Addr
	for _, s := range names {
		if a, err := netip.ParseAddr(s); err == nil {
			out = append(out, a.Unmap().WithZone(""))
		}
	}
	return out
}
