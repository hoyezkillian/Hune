// Package security surveille la machine du point de vue sécurité :
// connexions réseau, ports ouverts, protection (antivirus, pare-feu), services
// et journal des ouvertures de session. Il alimente la page HUNE Security de l'interface.
package security

import "time"

// Les noms JSON correspondent exactement à web/src/core/types.ts (interface SecurityReport).

type Report struct {
	MachineID   string      `json:"machineId"`
	UpdatedAt   time.Time   `json:"updatedAt"`
	Elevated    bool        `json:"elevated"`   // l'agent tourne-t-il en administrateur / root ?
	CanElevate  bool        `json:"canElevate"` // true = l'interface peut proposer « Relancer en admin »
	Listening   []Listener  `json:"listening"`
	Connections []Conn      `json:"connections"`
	Protection  Protection  `json:"protection"`
	Services    ServiceList `json:"services"`
	Events      EventLog    `json:"events"`
	Detection   Detection   `json:"detection"`
}

// Listener : un port TCP ouvert en écoute sur la machine.
type Listener struct {
	Port    uint32 `json:"port"`
	Address string `json:"address"` // 0.0.0.0, ::, 127.0.0.1…
	Process string `json:"process"`
	PID     int32  `json:"pid"`
	Exposed bool   `json:"exposed"` // true = joignable depuis le réseau, false = local uniquement
}

// Conn : une connexion TCP établie vers une autre machine.
type Conn struct {
	Process    string `json:"process"`
	PID        int32  `json:"pid"`
	LocalPort  uint32 `json:"localPort"`
	RemoteIP   string `json:"remoteIp"`
	RemotePort uint32 `json:"remotePort"`
	Scope      string `json:"scope"` // "lan" (réseau local) ou "internet"
}

type Protection struct {
	Available bool `json:"available"` // false = non mesurable sur ce système
	// Antivirus déclarés à Windows (Defender ou autre)
	Antivirus []string `json:"antivirus"`
	// Inscriptions d'antivirus dont le programme n'existe plus (restes de désinstallation)
	AntivirusLeftovers []string   `json:"antivirusLeftovers"`
	DefenderEnabled    bool       `json:"defenderEnabled"`
	RealTime           bool       `json:"realTime"`
	SignatureVersion   string     `json:"signatureVersion"`
	SignatureUpdated   *time.Time `json:"signatureUpdated"`
	QuickScanAgeDays   int        `json:"quickScanAgeDays"` // -1 = inconnu
	ThreatsDetected    int        `json:"threatsDetected"`  // détections dans l'historique, -1 = inconnu
	ThreatsActive      int        `json:"threatsActive"`    // menaces encore actives (non traitées), -1 = inconnu
	Firewall           []Firewall `json:"firewall"`
	FirewallAvailable  bool       `json:"firewallAvailable"`

	defenderUnknown bool // Windows n'a pas répondu sur Defender : ne pas le dire coupé
}

type Firewall struct {
	Profile string `json:"profile"` // Domain, Private, Public (ou nom de l'outil sous Linux)
	Enabled bool   `json:"enabled"`
}

type ServiceList struct {
	Available bool      `json:"available"`
	Running   int       `json:"running"`
	Stopped   int       `json:"stopped"`
	Total     int       `json:"total"`
	Items     []Service `json:"items"` // services à surveiller (sécurité, ou automatiques arrêtés)
}

type Service struct {
	Name        string `json:"name"`
	DisplayName string `json:"displayName"`
	State       string `json:"state"`     // running, stopped, failed…
	StartMode   string `json:"startMode"` // auto, manual, disabled
	Important   bool   `json:"important"` // service de sécurité suivi en priorité
	Expected    string `json:"expected"`  // état souhaité : "running", "stopped" ou "" (indifférent)
}

// EventLog : événements de sécurité lus dans le journal du système.
type EventLog struct {
	Available bool    `json:"available"`
	Reason    string  `json:"reason"` // pourquoi le journal n'est pas lisible (droits…)
	Hours     int     `json:"hours"`  // fenêtre lue (dernières N heures)
	Items     []Event `json:"items"`
}

// Event reprend la forme de SecurityEvent côté interface.
type Event struct {
	ID        string    `json:"id"`
	Time      time.Time `json:"time"`
	Kind      string    `json:"kind"`     // login_success, login_failed, lockout, account_change, log_cleared, sudo, protection, breach, suspicious, new_port, action
	Severity  string    `json:"severity"` // ok, warning, critical
	MachineID string    `json:"machineId"`
	SourceIP  string    `json:"sourceIp,omitempty"`
	Method    string    `json:"method,omitempty"` // ssh, rdp, network, local (pour les connexions)
	User      string    `json:"user,omitempty"`
	Message   string    `json:"message"`
}
