package actions

import (
	"context"
	"net/netip"
	"os"
	"os/exec"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/elevate"
)

// Vrais essais sur Windows : ils touchent au pare-feu et aux services, donc seulement sur la
// machine jetable de GitHub Actions (HUNE_SYSTEM_TESTS=1, voir .github/workflows/agent.yml).
func TestRealWindows(t *testing.T) {
	if os.Getenv("HUNE_SYSTEM_TESTS") != "1" {
		t.Skip("HUNE_SYSTEM_TESTS != 1")
	}
	ctx := context.Background()
	rule := func(ip string) bool {
		return netsh(ctx, "firewall", "show", "rule", ruleName(netip.MustParseAddr(ip))) == nil
	}
	for _, ip := range []string{"203.0.113.9", "2001:db8::9"} { // adresses réservées à la documentation
		if err := Perform(ctx, Block, ip); err != nil || !rule(ip) {
			t.Fatalf("block %s: %v", ip, err)
		}
		if err := Perform(ctx, Unblock, ip); err != nil || rule(ip) {
			t.Fatalf("unblock %s: %v", ip, err)
		}
		if err := Perform(ctx, Unblock, ip); err != nil {
			t.Fatalf("unblock twice: %v", err)
		}
	}
	if err := Perform(ctx, FirewallOn, "Public"); err != nil {
		t.Fatal(err)
	}
	// Service désactivé (cas de Windows Update), puis relancé et arrêté.
	_ = exec.Command("sc.exe", "stop", "Spooler").Run()
	if out, err := exec.Command("sc.exe", "config", "Spooler", "start=", "disabled").CombinedOutput(); err != nil {
		t.Fatalf("%v %s", err, out)
	}
	if err := Perform(ctx, StartService, "Spooler"); err != nil {
		t.Fatal("start:", err)
	}
	if err := Perform(ctx, StopService, "Spooler"); err != nil {
		t.Fatal("stop:", err)
	}
	if err := exec.Command("notepad.exe").Start(); err != nil {
		t.Fatal(err)
	}
	if err := Perform(ctx, CloseProgram, "Notepad.exe"); err != nil {
		t.Fatal("close:", err)
	}
	if len(vitalAddrs()) == 0 {
		t.Fatal("no vital address")
	}
	// Déjà administrateur : la copie se lance sans question. On vérifie qu'on lit bien son code
	// de sortie (le programme de test : 0 sans test à lancer, 2 avec une option inconnue).
	if code, err := elevate.Run([]string{"-test.run=^$"}); err != nil || code != 0 {
		t.Fatalf("elevate: %d %v", code, err)
	}
	if code, err := elevate.Run([]string{"-option-inconnue"}); err != nil || code != 2 {
		t.Fatalf("elevate exit code: %d %v", code, err)
	}
}
