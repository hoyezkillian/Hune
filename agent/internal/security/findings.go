package security

import (
	"fmt"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Findings transforme ce que la détection voit *maintenant* en événements datés,
// pour qu'ils entrent dans l'historique (et déclenchent les alertes).
//
// Chaque événement a un identifiant stable : tant que le problème dure, on retombe
// sur le même ID et l'historique ne le garde qu'une fois (une fois par jour pour
// les états qui durent, comme un antivirus coupé).
func Findings(r Report, now time.Time) []Event {
	day := now.UTC().Format("20060102")
	var out []Event
	add := func(id, kind, severity, msg string) {
		out = append(out, Event{ID: id, Time: now.UTC(), Kind: kind, Severity: severity, MachineID: r.MachineID, Message: msg})
	}

	p := r.Protection
	if p.Available {
		onlyDefender := len(p.Antivirus) > 0
		for _, a := range p.Antivirus {
			onlyDefender = onlyDefender && strings.Contains(strings.ToLower(a), "defender")
		}
		if onlyDefender && !p.DefenderEnabled && !p.defenderUnknown {
			add("prot-av-off-"+day, "protection", "critical", "Antivirus Microsoft Defender désactivé")
		}
		if p.DefenderEnabled && !p.RealTime {
			add("prot-rt-off-"+day, "protection", "critical", "Protection en temps réel coupée")
		}
		if p.ThreatsActive > 0 {
			add("prot-threat-"+day, "protection", "critical", text.Count(p.ThreatsActive, "%d menace(s) active(s) non traitée(s) par l’antivirus"))
		}
	}
	for _, fw := range p.Firewall {
		if !fw.Enabled {
			add("prot-fw-"+strings.ToLower(fw.Profile)+"-"+day, "protection", "critical", "Pare-feu désactivé ("+fw.Profile+")")
		}
	}

	d := r.Detection
	for _, a := range d.Attackers {
		if a.Succeeded {
			ev := Event{
				ID: "breach-" + a.Source + "-" + day, Time: a.Last, Kind: "breach", Severity: "critical", MachineID: r.MachineID,
				SourceIP: a.Source, Method: a.Method,
				Message: text.Count(a.Failures, "Connexion réussie après %d échec(s) depuis la même adresse"),
			}
			if len(a.Users) > 0 {
				ev.User = a.Users[0]
			}
			out = append(out, ev)
		}
	}
	for _, s := range d.Suspicious {
		ev := Event{
			// Sans les ports : l'un des deux change à chaque connexion, et le même programme qui se
			// reconnecte enverrait une alerte à chaque fois.
			ID:   fmt.Sprintf("susp-%s-%s-%s-%s", s.Process, s.RemoteIP, s.Reason, day),
			Time: now.UTC(), Kind: "suspicious", Severity: s.Severity, MachineID: r.MachineID, SourceIP: s.RemoteIP,
			Message: fmt.Sprintf("%s : %s", s.Process, s.Reason),
		}
		out = append(out, ev)
	}
	for _, np := range d.NewPorts {
		out = append(out, Event{
			// Sans la date : le port d'un jeu ou de Steam se rouvre chaque jour, une alerte suffit.
			ID: fmt.Sprintf("port-%d-%s", np.Port, np.Process), Time: np.Since, Kind: "new_port", Severity: "warning", MachineID: r.MachineID,
			Message: fmt.Sprintf("Nouveau port ouvert au réseau : %d (%s)", np.Port, np.Process),
		})
	}
	return out
}
