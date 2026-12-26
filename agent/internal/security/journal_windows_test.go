package security

import (
	"os"
	"os/exec"
	"strings"
	"testing"
)

// Un vrai événement avec des accents, écrit puis relu dans le journal « Application ».
func TestSystemJournalWithAccents(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("essai réel : HUNE_SYSTEM_TESTS=1")
	}
	const text = "Rémi à l'été"
	if out, err := exec.Command("eventcreate", "/t", "INFORMATION", "/id", "101", "/l", "APPLICATION", "/so", "HuneTest", "/d", text).CombinedOutput(); err != nil {
		t.Fatalf("eventcreate : %v %s", err, out)
	}
	evs, err := wevtutil(t.Context(), "Application", "*[System[Provider[@Name='HuneTest']]]")
	if err != nil || len(evs) == 0 {
		t.Fatalf("%d événements, %v", len(evs), err)
	}
	if len(evs[0].Data) == 0 || !strings.Contains(evs[0].Data[0].Value, text) {
		t.Fatalf("texte relu : %+v", evs[0].Data)
	}
}

func TestSystemProtectionIsReadable(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("essai réel : HUNE_SYSTEM_TESTS=1")
	}
	p := readProtection(t.Context())
	if !p.FirewallAvailable || len(p.Firewall) != 3 {
		t.Fatalf("pare-feu : %+v", p.Firewall)
	}
	t.Logf("%+v", p)
}
