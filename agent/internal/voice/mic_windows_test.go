package voice

import (
	"os"
	"path/filepath"
	"testing"
)

// Un vrai Windows, avec ou sans micro (la CI n'en a pas) : jamais de plantage, et un message clair.
func TestRealMic(t *testing.T) {
	t.Logf("micros : %q", listMics())
	playTone(true)
	playTone(false)
	for _, device := range []string{"", "un micro débranché"} {
		m, err := open(device)
		if err != nil {
			t.Logf("%q : %v", device, err)
			if os.Getenv("HUNE_TEST_SOUND") == "1" {
				t.Error("aucun micro sur ce PC ?")
			}
			continue
		}
		for range 20 {
			if part, err := m.Read(); err != nil || len(part) == 0 {
				t.Errorf("%d échantillons, %v", len(part), err)
				break
			}
		}
		m.Close()
	}
}

// Ce que Hune télécharge, dans un dossier avec un accent, sur une vraie phrase :
// HUNE_TEST_TOOLS=dossier go test ./internal/voice -run RealInstall -v
func TestRealInstall(t *testing.T) {
	dir := os.Getenv("HUNE_TEST_TOOLS")
	if dir == "" {
		t.Skip("HUNE_TEST_TOOLS absent")
	}
	dir = filepath.Join(dir, "Rémi")
	last := 0.0
	if err := Install(t.Context(), dir, func(p float64) { last = p }); err != nil {
		t.Fatal(err)
	}
	if !Installed(dir) || last < 0.9 || last > 1 {
		t.Fatalf("installé : %v, avancée %.2f", Installed(dir), last)
	}
	checkReal(t, dir)
}
