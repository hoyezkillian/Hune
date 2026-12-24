// Package brief : le brief du matin. Chaque jour à l'heure choisie, l'agent fait
// le point sur tous les modules (sécurité, PC, sauvegardes, Twitch, jeux) et
// l'affiche sur l'accueil, en option aussi dans un salon Discord. Avec une IA
// branchée, le texte est rédigé par elle ; sans IA, on garde la liste des points.
//
// Le paquet ne connaît pas les autres modules : main.go lui passe une fonction
// qui remplit Facts. Chaque module reste ainsi isolé.
package brief

import "time"

// Facts : ce que les modules savent ce matin. Les champs vides sont ignorés.
type Facts struct {
	Now  time.Time
	Name string // pseudo (Steam ou Twitch), sinon nom du PC

	Security SecurityFacts
	PC       PCFacts
	Twitch   TwitchFacts
	Gaming   GamingFacts
}

type SecurityFacts struct {
	RiskScore   int
	RiskLevel   string // low, medium, high
	Failed24h   int    // échecs de connexion
	Critical24h int    // événements critiques
	Warning24h  int
	TopSource   string // source qui a le plus échoué
	TopFailures int
	Issues      []string // pare-feu coupé, antivirus en retard…
}

type PCFacts struct {
	RAMPercent    float64
	Disks         []Disk // seulement ceux au-dessus du seuil d'alerte
	BackupsFailed []string
	BackupsOK     int
	LastBackup    *time.Time
}

type Disk struct {
	Mount    string
	Percent  float64
	FreeGB   float64
	Critical bool
}

type TwitchFacts struct {
	Configured bool
	LastLive   *LiveRecap // dernier live des 48 dernières heures
	PlansToday []Plan
}

type LiveRecap struct {
	Title, Game string
	Start       time.Time
	Minutes     int
	Peak, Avg   int
}

type Plan struct {
	At          time.Time
	Title, Game string
}

type GamingFacts struct {
	YesterdayMinutes int
	WeekMinutes      int
	TopGame          string // le plus joué cette semaine
	LastGame         string
	LastPlayed       *time.Time
	LastFPS          *float64 // FPS moyens de la dernière partie
	Goals            []string // objectifs en cours du jeu du moment
}

// forOnlineAI : ce qui part vers une IA en ligne. L'adresse IP qui a le plus échoué à se
// connecter reste sur le PC : l'IA n'en a pas besoin pour écrire.
func (f Facts) forOnlineAI() Facts {
	f.Security.TopSource, f.Security.TopFailures = "", 0
	return f
}
