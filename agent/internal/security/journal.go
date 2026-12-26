package security

import (
	"bufio"
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"regexp"
	"strings"
	"time"
)

// Lecture des lignes sshd / sudo de journalctl (format short-iso). Sans suffixe _linux : testable partout.

var (
	reFailed   = regexp.MustCompile(`Failed (?:password|publickey) for (?:invalid user )?(\S+) from (\S+)`)
	reInvalid  = regexp.MustCompile(`Invalid user (\S+) from (\S+)`)
	reAccepted = regexp.MustCompile(`Accepted (\S+) for (\S+) from (\S+)`)
	reSudo     = regexp.MustCompile(`^\s*(\S+) : .*COMMAND=(.+)$`)
)

// ParseJournal transforme la sortie de journalctl en événements.
func ParseJournal(out []byte) []Event {
	events := []Event{}
	sc := bufio.NewScanner(bytes.NewReader(out))
	sc.Buffer(nil, 1<<20) // une commande sudo peut être très longue
	for sc.Scan() {
		line := sc.Text()
		// "2026-12-07T15:00:00+0100 host sshd[123]: message"
		parts := strings.SplitN(line, " ", 3)
		if len(parts) < 3 {
			continue
		}
		t, err := time.Parse("2006-01-02T15:04:05-0700", parts[0])
		if err != nil { // systemd récent : +01:00 au lieu de +0100
			t, err = time.Parse(time.RFC3339, parts[0])
		}
		if err != nil {
			continue
		}
		tagMsg := strings.SplitN(parts[2], ": ", 2)
		if len(tagMsg) < 2 {
			continue
		}
		tag, msg := tagMsg[0], tagMsg[1]
		// Identifiant stable tiré du contenu de la ligne : la même ligne relue plus tard
		// garde le même ID, ce qui évite les doublons dans l'historique.
		sum := sha1.Sum([]byte(line))
		ev := Event{ID: "jr-" + hex.EncodeToString(sum[:8]), Time: t.UTC()}
		switch {
		case reFailed.MatchString(msg):
			m := reFailed.FindStringSubmatch(msg)
			ev.Kind, ev.Severity, ev.User, ev.SourceIP, ev.Message = "login_failed", "warning", m[1], m[2], "Échec de connexion SSH"
		case reInvalid.MatchString(msg):
			m := reInvalid.FindStringSubmatch(msg)
			ev.Kind, ev.Severity, ev.User, ev.SourceIP, ev.Message = "login_failed", "warning", m[1], m[2], "Tentative SSH avec un compte inexistant"
		case reAccepted.MatchString(msg):
			m := reAccepted.FindStringSubmatch(msg)
			how := map[string]string{"publickey": "par clé", "password": "par mot de passe"}[m[1]]
			ev.Kind, ev.Severity, ev.User, ev.SourceIP, ev.Message = "login_success", "ok", m[2], m[3], strings.TrimSpace("Connexion SSH "+how)
		case strings.HasPrefix(tag, "sudo") && reSudo.MatchString(msg):
			m := reSudo.FindStringSubmatch(msg)
			ev.Kind, ev.Severity, ev.User, ev.Message = "sudo", "ok", m[1], "sudo "+strings.TrimSpace(m[2])
		default:
			continue
		}
		if strings.HasPrefix(tag, "sshd") {
			ev.Method = "ssh"
		}
		events = append(events, ev)
	}
	return events
}
