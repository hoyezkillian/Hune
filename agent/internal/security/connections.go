package security

import (
	"context"
	"fmt"
	"net"
	"sort"
	"sync"
	"time"

	psnet "github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
)

// maxConns limite la liste envoyée à l'interface (un navigateur peut ouvrir des centaines de connexions).
const maxConns = 300

// readConnections liste les ports TCP en écoute et les connexions établies,
// avec le nom du programme responsable. Ne demande pas de droits administrateur.
func readConnections(ctx context.Context) ([]Listener, []Conn, error) {
	all, err := psnet.ConnectionsWithContext(ctx, "tcp")
	if err != nil {
		return nil, nil, err
	}
	names := processNames() // table complète si le système sait la fournir (Windows)
	if names == nil {
		names = map[int32]string{}
	}
	nameOf := func(pid int32) string {
		if n, ok := names[pid]; ok {
			return n
		}
		n := ""
		if pid == 4 {
			n = "System" // le noyau Windows (partage de fichiers, etc.)
		} else if pid > 0 {
			if p, err := process.NewProcessWithContext(ctx, pid); err == nil {
				n, _ = p.NameWithContext(ctx)
			}
		}
		if n == "" && pid > 0 {
			n = fmt.Sprintf("pid %d", pid)
		} else if n == "" {
			n = "inconnu" // processus non identifiable (connexion en cours de fermeture, droits…)
		}
		names[pid] = n
		return n
	}

	listening := []Listener{}
	seen := map[string]int{} // même port ouvert en IPv4 et IPv6 = une seule ligne
	conns := []Conn{}
	for _, c := range all {
		switch c.Status {
		case "LISTEN":
			key := fmt.Sprintf("%d/%d", c.Laddr.Port, c.Pid)
			exposed := !isLoopback(c.Laddr.IP)
			if i, ok := seen[key]; ok {
				listening[i].Exposed = listening[i].Exposed || exposed
				continue
			}
			seen[key] = len(listening)
			listening = append(listening, Listener{Port: c.Laddr.Port, Address: c.Laddr.IP, Process: nameOf(c.Pid), PID: c.Pid, Exposed: exposed})
		case "ESTABLISHED":
			if isLoopback(c.Raddr.IP) {
				continue // dialogue entre deux programmes du même PC : pas du trafic réseau
			}
			conns = append(conns, Conn{
				Process: nameOf(c.Pid), PID: c.Pid, LocalPort: c.Laddr.Port,
				RemoteIP: c.Raddr.IP, RemotePort: c.Raddr.Port, Scope: Scope(c.Raddr.IP),
			})
		}
	}
	sort.Slice(listening, func(i, j int) bool {
		if listening[i].Exposed != listening[j].Exposed {
			return listening[i].Exposed // les ports exposés d'abord
		}
		return listening[i].Port < listening[j].Port
	})
	sort.Slice(conns, func(i, j int) bool {
		if conns[i].Process != conns[j].Process {
			return conns[i].Process < conns[j].Process
		}
		return conns[i].RemoteIP < conns[j].RemoteIP
	})
	if len(conns) > maxConns {
		conns = conns[:maxConns]
	}
	return listening, conns, nil
}

func isLoopback(ip string) bool {
	p := net.ParseIP(ip)
	return p != nil && p.IsLoopback()
}

// tailnet : adresses données par Tailscale à tes propres appareils (100.64.0.0/10).
var tailnet = &net.IPNet{IP: net.IPv4(100, 64, 0, 0).To4(), Mask: net.CIDRMask(10, 32)}

var home struct {
	sync.Mutex
	read time.Time
	nets []*net.IPNet
}

// sameHome : en IPv6, les appareils de la maison ont des adresses publiques, mais le même début
// (/64) que ce PC. Les cartes réseau sont relues au plus toutes les minutes.
func sameHome(ip net.IP) bool {
	if ip.To4() != nil {
		return false
	}
	home.Lock()
	defer home.Unlock()
	if time.Since(home.read) > time.Minute {
		home.read, home.nets = time.Now(), nil
		addrs, _ := net.InterfaceAddrs()
		for _, a := range addrs {
			if n, ok := a.(*net.IPNet); ok && n.IP.To4() == nil && n.IP.IsGlobalUnicast() {
				home.nets = append(home.nets, &net.IPNet{IP: n.IP.Mask(net.CIDRMask(64, 128)), Mask: net.CIDRMask(64, 128)})
			}
		}
	}
	return inNets(ip, home.nets)
}

func inNets(ip net.IP, nets []*net.IPNet) bool {
	for _, n := range nets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}

// Scope dit si une adresse est sur le réseau local (box, autres appareils) ou sur Internet.
func Scope(ip string) string {
	p := net.ParseIP(ip)
	if p != nil && (p.IsPrivate() || p.IsLinkLocalUnicast() || p.IsLoopback() || tailnet.Contains(p) || sameHome(p)) {
		return "lan"
	}
	return "internet"
}
