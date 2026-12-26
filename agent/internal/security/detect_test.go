package security

import (
	"testing"
	"time"
)

func TestFindAttackers(t *testing.T) {
	base := time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)
	evs := []Event{
		{Kind: "login_failed", Severity: "critical", SourceIP: "185.220.101.47", User: "root", Method: "ssh", Time: base},
		{Kind: "login_failed", Severity: "critical", SourceIP: "185.220.101.47", User: "admin", Method: "ssh", Time: base.Add(time.Minute)},
		{Kind: "login_failed", Severity: "warning", SourceIP: "192.168.1.20", User: "killian", Method: "rdp", Time: base},
		{Kind: "login_success", Severity: "ok", SourceIP: "192.168.1.20", User: "killian", Time: base.Add(time.Minute)},
	}
	// 203.0.113.9 : trois échecs, puis il entre. 203.0.113.10 : entré avant ses échecs.
	for i := range 3 {
		for _, ip := range []string{"203.0.113.9", "203.0.113.10"} {
			evs = append(evs, Event{Kind: "login_failed", Severity: "warning", SourceIP: ip, User: "root", Time: base.Add(time.Duration(i) * time.Minute)})
		}
	}
	evs = append(evs, Event{Kind: "login_success", SourceIP: "203.0.113.9", Time: base.Add(time.Hour)}, Event{Kind: "login_success", SourceIP: "203.0.113.10", Time: base.Add(-time.Hour)})
	got := FindAttackers(evs)
	if len(got) != 4 {
		t.Fatalf("%d sources, attendu 4", len(got))
	}
	if got[0].Source != "203.0.113.10" || got[0].Succeeded || got[1].Source != "203.0.113.9" || !got[1].Succeeded {
		t.Errorf("seul celui qui entre après ses échecs inquiète : %+v", got[:2])
	}
	a := got[2]
	if a.Source != "185.220.101.47" || a.Failures != 2 || !a.BruteForce || a.Scope != "internet" || len(a.Users) != 2 || a.Succeeded {
		t.Errorf("première source inattendue : %+v", a)
	}
	if got[3].Succeeded || got[3].hostile() || got[3].Method != "rdp" {
		t.Errorf("une faute de frappe à la maison n'est pas une attaque : %+v", got[3])
	}
}

func TestFindSuspicious(t *testing.T) {
	listening := []Listener{{Port: 3389, Exposed: true}, {Port: 8080, Exposed: false}}
	conns := []Conn{
		{Process: "svchost.exe", LocalPort: 3389, RemoteIP: "45.95.147.12", RemotePort: 51000, Scope: "internet"}, // RDP entrant depuis Internet
		{Process: "evil.exe", LocalPort: 50123, RemoteIP: "203.0.113.9", RemotePort: 4444, Scope: "internet"},     // port Metasploit
		{Process: "sshd", LocalPort: 22, RemoteIP: "185.220.101.47", RemotePort: 40000, Scope: "internet"},        // attaquant connu
		{Process: "chrome.exe", LocalPort: 50200, RemoteIP: "142.250.1.1", RemotePort: 443, Scope: "internet"},    // normal
		{Process: "app.exe", LocalPort: 8080, RemoteIP: "192.168.1.30", RemotePort: 50000, Scope: "lan"},          // réseau local
	}
	got := FindSuspicious(conns, listening, []Attacker{{Source: "185.220.101.47", BruteForce: true}})
	if len(got) != 3 {
		t.Fatalf("%d connexions suspectes, attendu 3 : %+v", len(got), got)
	}
	want := []string{"critical", "warning", "critical"}
	for i, s := range got {
		if s.Severity != want[i] {
			t.Errorf("%s : gravité %s, attendu %s (%s)", s.Process, s.Severity, want[i], s.Reason)
		}
	}
}

func TestScoreRisk(t *testing.T) {
	calm := ScoreRisk(Report{Protection: Protection{Available: true, Antivirus: []string{"Windows Defender"}, DefenderEnabled: true, RealTime: true}})
	if calm.Score != 0 || calm.Level != "low" {
		t.Errorf("machine saine : %+v", calm)
	}
	bad := ScoreRisk(Report{
		Protection: Protection{Available: true, Antivirus: []string{"Windows Defender"}, Firewall: []Firewall{{Profile: "Public"}}},
		Detection:  Detection{Attackers: []Attacker{{Failures: 12, BruteForce: true}}},
	})
	// 30 (antivirus) + 15 (pare-feu) + 20 (force brute) = 65
	if bad.Score != 65 || bad.Level != "high" || bad.Factors[0].Points != 30 {
		t.Errorf("machine exposée : %+v", bad)
	}
}

func TestPortWatch(t *testing.T) {
	var w portWatch
	now := time.Now()
	if got := w.update([]Listener{{Port: 445, Exposed: true}}, now); len(got) != 0 {
		t.Fatalf("premier relevé = référence, rien de nouveau : %+v", got)
	}
	got := w.update([]Listener{{Port: 445, Exposed: true}, {Port: 4444, Exposed: true, Process: "nc"}, {Port: 8000}, {Port: 51234, Exposed: true}}, now.Add(time.Minute))
	if len(got) != 1 || got[0].Port != 4444 || got[0].Process != "nc" {
		t.Fatalf("seul 4444 est nouveau et exposé : %+v", got)
	}
	if got := w.update([]Listener{{Port: 445, Exposed: true}}, now.Add(2*time.Minute)); len(got) != 0 {
		t.Fatalf("port refermé : %+v", got)
	}
}

// Windows ouvre 2869 pour découvrir les appareils de la maison ; un autre programme, lui, est signalé.
func TestPortWatchKnowsWindowsDiscovery(t *testing.T) {
	var w portWatch
	now := time.Now()
	w.update(nil, now)
	if got := w.update([]Listener{{Port: 2869, Exposed: true, Process: "System", PID: 4}}, now); len(got) != 0 {
		t.Fatalf("port de Windows signalé : %+v", got)
	}
	for _, l := range []Listener{
		{Port: 2869, Exposed: true, Process: "System", PID: 1234}, // un nom se copie, pas le numéro 4
		{Port: 2869, Exposed: true, Process: "outil.exe", PID: 77},
		{Port: 8080, Exposed: true, Process: "System", PID: 4},
	} {
		if got := w.update([]Listener{l}, now); len(got) != 1 {
			t.Errorf("%+v doit être signalé : %+v", l, got)
		}
		w.update(nil, now)
	}
}

// Une adresse bloquée depuis Hune ne fait plus monter le score, sauf si elle était déjà entrée.
func TestBlockedAttackerLeavesScore(t *testing.T) {
	a := Attacker{Source: "185.220.101.47", Failures: 14, BruteForce: true}
	r := Report{Detection: Detection{Attackers: []Attacker{a}}}
	if ScoreRisk(r).Score == 0 {
		t.Fatal("attack should count")
	}
	r.Detection.Attackers[0].Blocked = true
	if s := ScoreRisk(r).Score; s != 0 {
		t.Fatalf("blocked: %d", s)
	}
	r.Detection.Attackers[0].Succeeded = true
	if ScoreRisk(r).Score == 0 {
		t.Fatal("breach must still count")
	}
}
