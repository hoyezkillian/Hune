//go:build windows || hune_ear

package voice

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// Le programme à part, joué par le programme de test lui-même.
func TestMain(m *testing.M) {
	if os.Getenv("HUNE_TEST_EAR") == "1" {
		os.Exit(RunEar())
	}
	os.Exit(m.Run())
}

func realEngine(t *testing.T, dir string) *engine {
	e := newEngine(func() string { return dir })
	e.command = func() (*exec.Cmd, error) {
		cmd := exec.Command(os.Args[0])
		cmd.Env = append(os.Environ(), "HUNE_TEST_EAR=1")
		return cmd, nil
	}
	t.Cleanup(e.stop)
	return e
}

func readWav(t *testing.T, path string) []int16 {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	b = b[strings.Index(string(b), "data")+8:]
	out := make([]int16, len(b)/2)
	for i := range out {
		out[i] = int16(uint16(b[2*i]) | uint16(b[2*i+1])<<8)
	}
	return out
}

// Avec le vrai moteur : HUNE_TEST_EAR_DIR=dossier go test -tags hune_ear -run RealEar -v ./internal/voice
func TestRealEar(t *testing.T) {
	dir := os.Getenv("HUNE_TEST_EAR_DIR")
	if dir == "" {
		t.Skip("HUNE_TEST_EAR_DIR absent")
	}
	checkReal(t, dir)
}

func checkReal(t *testing.T, dir string) {
	i18n.Set(i18n.French)
	e := realEngine(t, dir)
	start := time.Now()
	e.warm()
	t.Logf("prêt en %v", time.Since(start))
	phrase := readWav(t, filepath.Join("testdata", "fond-bleu.wav"))
	for _, hot := range []string{"", hotWords(i18n.French, []string{"Écran de fin", "L’été", "Z", "Straße 9"})} {
		start = time.Now()
		text, err := e.write(phrase, hot)
		t.Logf("%q en %v", text, time.Since(start))
		if err != nil || !strings.Contains(text, "fond bleu et violet") || hot != "" && !strings.HasPrefix(text, "Mets") {
			t.Errorf("%q %v", text, err)
		}
	}
	if text, err := e.write(hum(4000, 0.05), hotWords(i18n.French, nil)); err != nil || clean(text) != "" {
		t.Errorf("un bruit a donné %q, %v", text, err)
	}
	// Le programme s'arrête en route : la phrase suivante le relance.
	e.mu.Lock()
	_ = e.cmd.Process.Kill()
	e.mu.Unlock()
	if text, err := e.write(phrase, ""); err != nil || text == "" {
		t.Errorf("après un arrêt : %q %v", text, err)
	}

	// Toute la chaîne, au vrai rythme du micro : du dernier mot à la phrase écrite.
	m, _ := module(t, nil)
	m.eng, m.write = e, e.write
	m.open = func(string) (mic, error) {
		return &fakeMic{left: join(hum(500, 0.002), phrase, hum(4000, 0.002)), pace: 50 * time.Millisecond, closed: new(atomic.Bool)}, nil
	}
	_ = m.Activate()
	until(t, m, "installation", func(s State) bool { return s.On })
	_, _ = m.Toggle("p1")
	var seen []string
	for st := m.State(); st.Phase != idle; st = m.State() {
		if st.Partial != "" && (len(seen) == 0 || seen[len(seen)-1] != st.Partial) {
			seen = append(seen, st.Partial)
		}
		time.Sleep(5 * time.Millisecond)
	}
	st := m.State()
	t.Logf("pendant la phrase : %q ; prête %d ms après le dernier mot", seen, st.Took)
	if text, _ := m.Take(st.ID, "p1"); !strings.Contains(text, "fond bleu et violet") || st.Took > 1500 {
		t.Errorf("%q en %d ms (%s)", text, st.Took, st.Error)
	}
}
