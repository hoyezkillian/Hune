package voice

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/editor"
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

// Le Whisper que Hune télécharge, dans un dossier avec un accent, sur une vraie phrase avec des accents :
// HUNE_TEST_TOOLS=dossier go test ./internal/voice -run RealInstall
func TestRealInstall(t *testing.T) {
	dir := os.Getenv("HUNE_TEST_TOOLS")
	if dir == "" {
		t.Skip("HUNE_TEST_TOOLS absent")
	}
	e := editor.New(filepath.Join(dir, "Rémi", "editor.json"), nil)
	files := func(model string) (Files, bool) {
		d, cli, m, vad, ok := e.VoiceFiles(model)
		return Files{Dir: d, CLI: cli, Model: m, VAD: vad}, ok
	}
	if err := e.InstallVoice(t.Context(), "fast", func(s string, _ float64) {
		if s != "" {
			t.Log(s)
		}
	}); err != nil {
		t.Fatal(err)
	}
	if _, ok := files("fast"); !ok {
		t.Fatal("il manque un fichier")
	}
	checkRealWhisper(t, files)
}
