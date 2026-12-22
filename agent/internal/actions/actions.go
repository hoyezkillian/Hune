// Package actions permet d'agir directement depuis une alerte : bloquer une adresse,
// fermer un programme, relancer ou arrêter un service, réactiver le pare-feu.
//
// La plupart de ces actions demandent les droits administrateur. Sous Windows, si l'agent
// ne les a pas, il lance une copie de lui-même en admin pour cette seule action
// (`hune -do block -target 1.2.3.4`) : Windows demande ton accord, l'action se fait, la
// copie se ferme. L'agent n'a pas besoin de tourner en admin.
package actions

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"regexp"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/procs"
)

// Actions possibles (champ kind de POST /api/actions).
const (
	Block        = "block"         // cible : adresse IP
	Unblock      = "unblock"       // cible : adresse IP
	CloseProgram = "close"         // cible : nom du programme
	StartService = "start-service" // cible : nom du service
	StopService  = "stop-service"  // cible : nom du service
	FirewallOn   = "firewall-on"   // cible : profil (Domain, Private, Public)
	OpenDefender = "open-defender" // ouvre l'application Sécurité Windows
)

var (
	// ErrAdmin : il faut les droits administrateur (ou root).
	ErrAdmin = errors.New("droits administrateur nécessaires")
	// ErrUnsupported : action impossible sur ce système.
	ErrUnsupported = errors.New("action indisponible sur ce système")
	ErrNotRunning  = errors.New("ce programme n’est plus ouvert")
	errBadTarget   = errors.New("cible invalide")
)

var (
	serviceName = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.@:-]{0,127}$`)
	profiles    = map[string]string{"domain": "domainprofile", "private": "privateprofile", "public": "publicprofile"}
)

// ParseIP nettoie une adresse et refuse celles qu'on ne doit jamais bloquer
// (ce PC lui-même, diffusion…).
func ParseIP(s string) (netip.Addr, error) {
	a, err := netip.ParseAddr(strings.TrimSpace(s))
	if err != nil {
		return a, errors.New("ce n’est pas une adresse IP")
	}
	a = a.Unmap().WithZone("")
	if a.IsLoopback() || a.IsUnspecified() || a.IsMulticast() || a == netip.AddrFrom4([4]byte{255, 255, 255, 255}) {
		return a, errors.New("cette adresse ne peut pas être bloquée")
	}
	return a, nil
}

// Perform fait l'action avec les droits actuels. Renvoie ErrAdmin s'ils ne suffisent pas.
// Tourne dans l'agent, ou dans sa copie lancée en administrateur : tout est donc revérifié ici.
func Perform(ctx context.Context, kind, target string) error {
	switch kind {
	case Block, Unblock:
		ip, err := ParseIP(target)
		if err != nil {
			return err
		}
		if kind == Block {
			return blockIP(ctx, ip)
		}
		return unblockIP(ctx, ip)
	case CloseProgram:
		return closeProgram(ctx, target)
	case StartService, StopService:
		if !serviceName.MatchString(target) {
			return errBadTarget
		}
		if kind == StartService {
			return startService(ctx, target)
		}
		return stopService(ctx, target)
	case FirewallOn:
		p, ok := profiles[strings.ToLower(target)]
		if !ok {
			return errBadTarget
		}
		return firewallOn(ctx, p)
	case OpenDefender:
		return openDefender()
	}
	return errBadTarget
}

func closeProgram(ctx context.Context, name string) error {
	if procs.BaseName(name) == "" {
		return errBadTarget
	}
	if procs.In(name, procs.System) {
		return fmt.Errorf("« %s » est indispensable à ton PC : Hune ne le ferme pas", name)
	}
	n, denied, err := procs.Kill(ctx, []string{name})
	switch {
	case err != nil:
		return err
	case denied != nil && isDenied(denied):
		return ErrAdmin
	case denied != nil && n == 0: // sinon : un processus déjà disparu avec son programme
		return denied
	case n == 0:
		return ErrNotRunning
	}
	return nil
}

// Codes de sortie de la copie lancée en administrateur.
const (
	exitOK = iota
	exitFailed
	exitDenied
	exitNotRunning
	exitUnsupported
)

// RunElevated est appelé par main quand l'agent est lancé avec -do : une action, puis on quitte.
func RunElevated(kind, target string) int {
	switch err := Perform(context.Background(), kind, target); {
	case err == nil:
		return exitOK
	case errors.Is(err, ErrAdmin):
		return exitDenied
	case errors.Is(err, ErrNotRunning):
		return exitNotRunning
	case errors.Is(err, ErrUnsupported):
		return exitUnsupported
	default:
		return exitFailed
	}
}

var errRefused = errors.New("Windows refuse, même avec ton accord : cet élément est protégé. Passe par l’application Sécurité Windows")

func fromExit(code int) error {
	switch code {
	case exitOK:
		return nil
	case exitDenied:
		return errRefused
	case exitNotRunning:
		return ErrNotRunning
	case exitUnsupported:
		return ErrUnsupported
	}
	return errors.New("Windows n’a pas pu faire cette action")
}
