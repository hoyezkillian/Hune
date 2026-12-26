package security

import (
	"bytes"
	"encoding/xml"
	"strings"
	"time"
	"unicode/utf16"
)

// Lecture des événements du journal de sécurité Windows (format XML de wevtutil).
// Ce fichier n'a pas de suffixe _windows : il compile partout, ce qui permet de le tester sous Linux.

type winEvent struct {
	System struct {
		EventID       int    `xml:"EventID"`
		EventRecordID string `xml:"EventRecordID"`
		TimeCreated   struct {
			SystemTime string `xml:"SystemTime,attr"`
		} `xml:"TimeCreated"`
	} `xml:"System"`
	Data []struct {
		Name  string `xml:"Name,attr"`
		Value string `xml:",chardata"`
	} `xml:"EventData>Data"`
}

func (e winEvent) get(name string) string {
	for _, d := range e.Data {
		if d.Name == name {
			return strings.TrimSpace(d.Value)
		}
	}
	return ""
}

var logonTypes = map[string]string{
	"2": "session locale", "3": "accès réseau", "4": "tâche planifiée", "5": "service",
	"7": "déverrouillage", "8": "réseau (texte clair)", "9": "identifiants alternatifs",
	"10": "bureau à distance", "11": "session en cache",
}

// logonMethods range les types d'ouverture de session par moyen d'accès.
var logonMethods = map[string]string{
	"2": "local", "7": "local", "11": "local",
	"3": "network", "8": "network",
	"10": "rdp",
}

// ParseWinEvents lit la sortie XML de wevtutil (des <Event> les uns après les autres).
func ParseWinEvents(out []byte) ([]winEvent, error) {
	out = toUTF8(out)
	var doc struct {
		Events []winEvent `xml:"Event"`
	}
	if err := xml.Unmarshal(append(append([]byte("<Events>"), out...), []byte("</Events>")...), &doc); err != nil {
		// Un seul événement mal écrit ne doit pas cacher tout le journal : on les lit un par un.
		var events []winEvent
		for _, part := range bytes.SplitAfter(out, []byte("</Event>")) {
			var e winEvent
			if xml.Unmarshal(part, &e) == nil {
				events = append(events, e)
			}
		}
		if len(events) == 0 {
			return nil, err
		}
		return events, nil
	}
	return doc.Events, nil
}

// toUTF8 : wevtutil écrit en UTF-16 avec /uni:true. Sans cette option, il utilise l'ancien
// codage de la console et les accents (compte « Rémi ») rendent tout le journal illisible.
func toUTF8(b []byte) []byte {
	if n := len(b); n >= 2 && (b[0] == 0xFF && b[1] == 0xFE || b[0] != 0 && b[1] == 0) {
		u := make([]uint16, 0, n/2)
		for i := 0; i+1 < n; i += 2 {
			u = append(u, uint16(b[i])|uint16(b[i+1])<<8)
		}
		b = []byte(strings.TrimPrefix(string(utf16.Decode(u)), "\uFEFF"))
	}
	return bytes.ToValidUTF8(b, []byte("\uFFFD"))
}

// systemAccount : comptes techniques de Windows, sans intérêt pour l'utilisateur.
func systemAccount(user string) bool {
	u := strings.ToUpper(user)
	return user == "" || user == "-" || strings.HasSuffix(user, "$") || strings.HasPrefix(u, "DWM-") || strings.HasPrefix(u, "UMFD-") ||
		u == "SYSTEM" || u == "LOCAL SERVICE" || u == "NETWORK SERVICE" || u == "ANONYMOUS LOGON"
}

func cleanIP(ip string) string {
	if ip == "-" || ip == "127.0.0.1" || ip == "::1" {
		return ""
	}
	return ip
}

// InterpretWinEvent traduit un événement brut en événement lisible. ok=false : à ignorer.
func InterpretWinEvent(e winEvent) (Event, bool) {
	t, err := time.Parse(time.RFC3339Nano, e.System.TimeCreated.SystemTime)
	if err != nil {
		return Event{}, false
	}
	ev := Event{ID: "win-" + e.System.EventRecordID, Time: t.UTC()}
	user := e.get("TargetUserName")
	how := logonTypes[e.get("LogonType")]
	method := logonMethods[e.get("LogonType")]
	switch e.System.EventID {
	case 4624:
		if systemAccount(user) {
			return Event{}, false
		}
		ev.Kind, ev.Severity, ev.User, ev.SourceIP, ev.Method = "login_success", "ok", user, cleanIP(e.get("IpAddress")), method
		ev.Message = "Ouverture de session réussie · " + how
		if e.get("LogonType") == "10" {
			ev.Severity = "warning" // une connexion bureau à distance mérite d'être vue
		}
	case 4625:
		ev.Kind, ev.Severity, ev.User, ev.SourceIP, ev.Method = "login_failed", "warning", user, cleanIP(e.get("IpAddress")), method
		ev.Message = "Échec d’ouverture de session · " + how
	case 4740:
		ev.Kind, ev.Severity, ev.User = "lockout", "critical", user
		ev.Message = "Compte verrouillé après trop d’échecs"
	case 4720:
		ev.Kind, ev.Severity, ev.User = "account_change", "warning", user
		ev.Message = "Nouveau compte utilisateur créé par " + e.get("SubjectUserName")
	case 4732:
		ev.Kind, ev.Severity, ev.User = "account_change", "warning", strings.TrimPrefix(e.get("MemberName"), "-") // « - » pour un compte de ce PC
		ev.Message = "Compte ajouté au groupe " + e.get("TargetUserName")
		if strings.EqualFold(e.get("TargetUserName"), "Administrateurs") || strings.EqualFold(e.get("TargetUserName"), "Administrators") {
			ev.Severity = "critical"
		}
	case 1102:
		ev.Kind, ev.Severity, ev.User = "log_cleared", "critical", e.get("SubjectUserName")
		ev.Message = "Le journal de sécurité a été effacé"
	default:
		return Event{}, false
	}
	return ev, true
}
