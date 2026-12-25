package editor

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// Télécharge pour de vrai ffmpeg, yt-dlp et deno, puis les lance.
// HUNE_TEST_TOOLS=dossier go test ./internal/editor -run RealTools
func TestRealTools(t *testing.T) {
	dir := os.Getenv("HUNE_TEST_TOOLS")
	if dir == "" {
		t.Skip("HUNE_TEST_TOOLS absent")
	}
	m := New(filepath.Join(dir, "editor.json"), nil)
	for name, flag := range map[string]string{"ffmpeg": "-version", "yt-dlp": "--version", "deno": "--version"} {
		p, err := m.Tool(t.Context(), name, func(s string) { t.Log(s) })
		if err != nil {
			t.Errorf("%s : %v", name, err)
			continue
		}
		out, err := exec.Command(p, flag).CombinedOutput()
		if err != nil {
			t.Errorf("%s ne se lance pas : %v %s", p, err, out)
		}
		t.Logf("%s\n%.80s", p, out)
	}
}
