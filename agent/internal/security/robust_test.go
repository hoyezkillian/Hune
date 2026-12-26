package security

import (
	"bytes"
	"net"
	"testing"
	"time"
	"unicode/utf16"
)

func TestJournalNewTimeFormatAndLongLines(t *testing.T) {
	long := "2026-12-07T15:00:01+01:00 acer sudo[2]: killian : PWD=/ ; COMMAND=/bin/echo " + string(bytes.Repeat([]byte("x"), 100_000)) + "\n"
	out := long + "2026-12-07T15:00:02+01:00 acer sshd[1]: Failed password for root from 203.0.113.9 port 2 ssh2\n"
	if evs := ParseJournal([]byte(out)); len(evs) != 2 || evs[1].SourceIP != "203.0.113.9" {
		t.Fatalf("%d événements", len(evs))
	}
}

func utf16le(s string) []byte {
	var out []byte
	for _, u := range utf16.Encode([]rune(s)) {
		out = append(out, byte(u), byte(u>>8))
	}
	return out
}

const eventXML = `<Event><System><EventID>4625</EventID><EventRecordID>7</EventRecordID><TimeCreated SystemTime='2026-12-07T15:00:00Z'/></System><EventData><Data Name='TargetUserName'>Rémi</Data></EventData></Event>`

func TestWinEventsSurviveAccents(t *testing.T) {
	bad := bytes.ReplaceAll([]byte(eventXML), []byte("é"), []byte{0x82}) // codage de la console française
	for name, in := range map[string][]byte{
		"utf-8": []byte(eventXML), "utf-16": utf16le(eventXML), "utf-16 bom": utf16le("\uFEFF" + eventXML),
		"un événement abîmé": []byte("<Event><System><Event\x01ID></Event>" + eventXML), "console": bad,
	} {
		evs, err := ParseWinEvents(in)
		if err != nil || len(evs) != 1 || evs[0].System.EventID != 4625 {
			t.Errorf("%s : %+v %v", name, evs, err)
		} else if u := evs[0].get("TargetUserName"); name != "console" && u != "Rémi" {
			t.Errorf("%s : compte %q", name, u)
		}
	}
}

// Un programme qui se reconnecte change de port local : une seule alerte par jour.
func TestFindingsKeepOneAlertPerProblem(t *testing.T) {
	now := time.Date(2026, 12, 8, 10, 0, 0, 0, time.UTC)
	s := Suspicious{Process: "tor.exe", RemoteIP: "203.0.113.9", RemotePort: 9001, LocalPort: 50001, Severity: "warning", Reason: "relais Tor"}
	again := s
	again.LocalPort = 50777
	evs := Findings(Report{Detection: Detection{Suspicious: []Suspicious{s, again}, NewPorts: []NewPort{
		{Port: 27036, Process: "steam.exe", Since: now}, {Port: 27036, Process: "steam.exe", Since: now.Add(24 * time.Hour)}}}}, now)
	if len(evs) != 4 || evs[0].ID != evs[1].ID || evs[2].ID != evs[3].ID {
		t.Fatalf("%+v", evs)
	}
}

func TestUnknownDefenderIsNotReportedOff(t *testing.T) {
	r := Report{Protection: Protection{Available: true, Antivirus: []string{"Windows Defender"}, defenderUnknown: true}}
	if evs := Findings(r, time.Now()); len(evs) != 0 || ScoreRisk(r).Score != 0 {
		t.Fatalf("%+v", evs)
	}
}

func TestOwnDevicesAreAtHome(t *testing.T) {
	if Scope("100.101.102.103") != "lan" { // Tailscale
		t.Error("Tailscale")
	}
	if Scope("100.128.0.1") != "internet" {
		t.Error("100.128.0.1 n'est pas Tailscale")
	}
	_, mine, _ := net.ParseCIDR("2a01:e0a:1:2::/64")
	if !inNets(net.ParseIP("2a01:e0a:1:2::beef"), []*net.IPNet{mine}) || inNets(net.ParseIP("2a01:e0a:1:3::beef"), []*net.IPNet{mine}) {
		t.Error("même /64")
	}
}
