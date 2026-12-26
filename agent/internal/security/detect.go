package security

// Détection : on croise les données du rapport (journal, ports, connexions, protection)
// pour repérer ce qui ressemble à une attaque, et on résume le tout en un score de risque.
// Tout est calculé ici, sans appel à Internet : aucune donnée de ta machine ne sort.

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Detection : ce que l'agent a repéré, plus le score de risque global.
type Detection struct {
	Risk       Risk         `json:"risk"`
	Attackers  []Attacker   `json:"attackers"`  // sources d'échecs de connexion (SSH, bureau à distance…)
	NewPorts   []NewPort    `json:"newPorts"`   // ports ouverts au réseau depuis le démarrage de l'agent
	Suspicious []Suspicious `json:"suspicious"` // connexions qui méritent un coup d'œil
}

// Attacker regroupe les échecs de connexion d'une même source.
type Attacker struct {
	Source     string    `json:"source"` // adresse IP, ou "compte <nom>" si l'IP est inconnue
	Scope      string    `json:"scope"`  // lan, internet, ou "" si inconnu
	Method     string    `json:"method"` // ssh, rdp, network, local
	Failures   int       `json:"failures"`
	Users      []string  `json:"users"` // comptes essayés
	First      time.Time `json:"first"`
	Last       time.Time `json:"last"`
	BruteForce bool      `json:"bruteForce"` // rafale de 5 échecs ou plus en 10 min
	Succeeded  bool      `json:"succeeded"`  // après plusieurs échecs, la même source a fini par se connecter !
	Blocked    bool      `json:"blocked"`    // adresse bloquée depuis Hune (package actions)
}

// NewPort : un port joignable depuis le réseau qui n'était pas ouvert au lancement de l'agent.
type NewPort struct {
	Port    uint32    `json:"port"`
	Process string    `json:"process"`
	Since   time.Time `json:"since"`
}

// Suspicious : une connexion établie qui sort de l'ordinaire.
type Suspicious struct {
	Process    string `json:"process"`
	RemoteIP   string `json:"remoteIp"`
	RemotePort uint32 `json:"remotePort"`
	LocalPort  uint32 `json:"localPort"`
	Severity   string `json:"severity"` // warning, critical
	Reason     string `json:"reason"`
}

// Risk : score de 0 (rien à signaler) à 100, et ce qui le compose.
type Risk struct {
	Score   int          `json:"score"`
	Level   string       `json:"level"` // low, medium, high
	Factors []RiskFactor `json:"factors"`
}

type RiskFactor struct {
	Points int    `json:"points"`
	Text   string `json:"text"`
}

// Ports distants souvent utilisés par des logiciels malveillants ou des outils d'attaque.
var suspiciousRemotePorts = map[uint32]string{
	23:    "Telnet, protocole non chiffré",
	1337:  "port « leet », courant chez les outils de piratage",
	4444:  "port par défaut de Metasploit (prise de contrôle à distance)",
	5555:  "débogage Android (ADB) à distance",
	6666:  "IRC, souvent utilisé par les botnets",
	6667:  "IRC, souvent utilisé par les botnets",
	9001:  "relais Tor",
	9030:  "annuaire Tor",
	31337: "port « elite », courant chez les portes dérobées",
}

// Ports sensibles : les exposer au réseau donne une prise directe sur la machine.
var sensitivePorts = map[uint32]string{
	21: "FTP", 22: "SSH", 23: "Telnet", 445: "partage Windows (SMB)", 3306: "MySQL",
	3389: "bureau à distance", 5432: "PostgreSQL", 5900: "VNC", 6379: "Redis", 27017: "MongoDB",
}

// guesses : à partir de combien d'échecs une source n'est plus quelqu'un qui s'est trompé de
// touche. Sur le réseau de la maison, on laisse plus de marge : c'est presque toujours toi.
func guesses(scope string) int {
	if scope == "internet" {
		return 3
	}
	return 5
}

// hostile : cette source cherche vraiment un mot de passe.
func (a Attacker) hostile() bool {
	return a.BruteForce || a.Succeeded || a.Failures >= guesses(a.Scope)
}

// FindAttackers regroupe les échecs de connexion par source, du plus insistant au moins insistant.
func FindAttackers(events []Event) []Attacker {
	by := map[string]*Attacker{}
	success := map[string][]time.Time{}
	failed := map[string][]time.Time{}
	for _, e := range events {
		key := e.SourceIP
		if key == "" {
			key = "compte " + e.User
		}
		if e.Kind == "login_success" && e.SourceIP != "" {
			success[e.SourceIP] = append(success[e.SourceIP], e.Time)
		}
		if e.Kind != "login_failed" {
			continue
		}
		a := by[key]
		if a == nil {
			a = &Attacker{Source: key, Method: e.Method, First: e.Time, Last: e.Time, Users: []string{}}
			if e.SourceIP != "" {
				a.Scope = Scope(e.SourceIP)
			}
			by[key] = a
		}
		a.Failures++
		failed[key] = append(failed[key], e.Time)
		if e.Time.Before(a.First) {
			a.First = e.Time
		}
		if e.Time.After(a.Last) {
			a.Last = e.Time
		}
		if e.User != "" && !slices.Contains(a.Users, e.User) && len(a.Users) < 5 {
			a.Users = append(a.Users, e.User)
		}
		if e.Severity == "critical" { // MarkBruteForce est passé avant
			a.BruteForce = true
		}
	}
	out := make([]Attacker, 0, len(by))
	for _, a := range by {
		// Une connexion réussie n'inquiète que si elle vient après une série d'échecs.
		for _, ok := range success[a.Source] {
			before := 0
			for _, t := range failed[a.Source] {
				if t.Before(ok) {
					before++
				}
			}
			a.Succeeded = a.Succeeded || before >= guesses(a.Scope)
		}
		out = append(out, *a)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Failures != out[j].Failures {
			return out[i].Failures > out[j].Failures
		}
		return out[i].Source < out[j].Source
	})
	return out
}

// FindSuspicious passe les connexions établies au crible.
func FindSuspicious(conns []Conn, listening []Listener, attackers []Attacker) []Suspicious {
	exposed := map[uint32]bool{}
	for _, l := range listening {
		if l.Exposed {
			exposed[l.Port] = true
		}
	}
	hostile := map[string]bool{}
	for _, a := range attackers {
		hostile[a.Source] = a.hostile()
	}
	out := []Suspicious{}
	for _, c := range conns {
		s := Suspicious{Process: c.Process, RemoteIP: c.RemoteIP, RemotePort: c.RemotePort, LocalPort: c.LocalPort}
		switch {
		case hostile[c.RemoteIP]:
			s.Severity, s.Reason = "critical", "connectée à une adresse qui a raté des connexions sur cette machine"
		case c.Scope == "internet" && exposed[c.LocalPort] && c.LocalPort < 49152:
			// quelqu'un sur Internet est entré par un port ouvert de la machine
			s.Severity, s.Reason = "warning", fmt.Sprintf("connexion entrante depuis Internet sur le port %d", c.LocalPort)
			if name, ok := sensitivePorts[c.LocalPort]; ok {
				s.Severity, s.Reason = "critical", fmt.Sprintf("connexion entrante depuis Internet sur le port %d (%s)", c.LocalPort, name)
			}
		case c.Scope == "internet" && suspiciousRemotePorts[c.RemotePort] != "":
			s.Severity, s.Reason = "warning", fmt.Sprintf("port distant %d : %s", c.RemotePort, suspiciousRemotePorts[c.RemotePort])
		default:
			continue
		}
		out = append(out, s)
	}
	return out
}

// ScoreRisk additionne des points pour chaque problème, plafonnés à 100.
// Barème volontairement simple, pour qu'on puisse l'expliquer ligne par ligne.
func ScoreRisk(r Report) Risk {
	var f []RiskFactor
	add := func(points int, format string, args ...any) {
		if points > 0 {
			n := 0
			if len(args) > 0 {
				n, _ = args[0].(int)
			}
			f = append(f, RiskFactor{Points: points, Text: text.Agree(n, fmt.Sprintf(format, args...))})
		}
	}
	capAt := func(n, max int) int { return min(n, max) }

	p := r.Protection
	if p.Available {
		onlyDefender := len(p.Antivirus) > 0
		for _, a := range p.Antivirus {
			onlyDefender = onlyDefender && strings.Contains(strings.ToLower(a), "defender")
		}
		if onlyDefender && !p.DefenderEnabled && !p.defenderUnknown {
			add(30, "Antivirus désactivé")
		}
		if p.DefenderEnabled && !p.RealTime {
			add(25, "Protection en temps réel coupée")
		}
		if p.ThreatsActive > 0 {
			add(30, "%d menace(s) active(s) non traitée(s)", p.ThreatsActive)
		}
	}
	off := 0
	for _, fw := range p.Firewall {
		if !fw.Enabled {
			off++
		}
	}
	add(capAt(15*off, 30), "Pare-feu coupé sur %d profil(s)", off)

	d := r.Detection
	brute, failures, breached := 0, 0, 0
	for _, a := range d.Attackers {
		if a.Blocked && !a.Succeeded {
			continue // elle ne peut plus rien tenter
		}
		failures += a.Failures
		if a.BruteForce {
			brute++
		}
		if a.Succeeded {
			breached++
		}
	}
	add(capAt(30*breached, 40), "%d connexion(s) réussie(s) après des échecs", breached)
	add(capAt(20*brute, 40), "%d attaque(s) par essais de mots de passe", brute)
	if failures > 0 && brute == 0 {
		add(capAt(2+failures/5, 10), "%d échec(s) de connexion", failures)
	}
	critical := 0
	for _, e := range r.Events.Items {
		if e.Kind == "log_cleared" || (e.Kind == "account_change" && e.Severity == "critical") {
			critical++
		}
	}
	add(capAt(20*critical, 40), "%d changement(s) sensible(s) : journal effacé ou compte promu administrateur", critical)

	var warn, crit int
	for _, s := range d.Suspicious {
		if s.Severity == "critical" {
			crit++
		} else {
			warn++
		}
	}
	add(capAt(25*crit, 50), "%d connexion(s) très suspecte(s)", crit)
	add(capAt(8*warn, 24), "%d connexion(s) inhabituelle(s)", warn)
	add(capAt(5*len(d.NewPorts), 15), "%d nouveau(x) port(s) ouvert(s) au réseau", len(d.NewPorts))

	var names []string
	for _, l := range r.Listening {
		if name, ok := sensitivePorts[l.Port]; ok && l.Exposed && !slices.Contains(names, name) {
			names = append(names, name)
		}
	}
	add(capAt(3*len(names), 9), "Ports sensibles ouverts au réseau : %s", strings.Join(names, ", "))

	score := 0
	for _, x := range f {
		score += x.Points
	}
	score = min(score, 100)
	level := "low"
	switch {
	case score >= 50:
		level = "high"
	case score >= 20:
		level = "medium"
	}
	sort.SliceStable(f, func(i, j int) bool { return f[i].Points > f[j].Points })
	if f == nil {
		f = []RiskFactor{}
	}
	return Risk{Score: score, Level: level, Factors: f}
}

// windowsOwn : port que Windows ouvre et referme tout seul. 2869/TCP sert à recevoir les nouvelles
// des appareils de la maison (box, télé, enceintes : UPnP, « SSDP event notification » dans la liste
// de Microsoft) ; il apparaît à chaque découverte. Seul le système lui-même est cru, à son numéro de
// processus (4, toujours le noyau) et non à son nom : un autre programme sur ce port reste signalé.
func windowsOwn(l Listener) bool { return l.Port == 2869 && l.PID == 4 }

// portWatch retient les ports exposés vus au premier relevé ; ceux qui apparaissent ensuite sont « nouveaux ».
type portWatch struct {
	baseline map[uint32]bool
	seen     map[uint32]time.Time
}

func (w *portWatch) update(listening []Listener, now time.Time) []NewPort {
	open := map[uint32]Listener{}
	for _, l := range listening {
		// Les ports au-delà de 49152 sont attribués au hasard par le système
		// (Spotify, Discord…) : trop de bruit pour les suivre.
		if l.Exposed && l.Port < 49152 && !windowsOwn(l) {
			open[l.Port] = l
		}
	}
	if w.baseline == nil { // premier relevé : c'est la référence
		w.baseline, w.seen = map[uint32]bool{}, map[uint32]time.Time{}
		for port := range open {
			w.baseline[port] = true
		}
		return []NewPort{}
	}
	out := []NewPort{}
	for port, l := range open {
		if w.baseline[port] {
			continue
		}
		since, ok := w.seen[port]
		if !ok {
			since = now
			w.seen[port] = now
		}
		out = append(out, NewPort{Port: port, Process: l.Process, Since: since})
	}
	for port := range w.seen { // port refermé : on l'oublie
		if _, ok := open[port]; !ok {
			delete(w.seen, port)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Port < out[j].Port })
	return out
}
