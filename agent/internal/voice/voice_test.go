package voice

import (
	"context"
	"errors"
	"math"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

// hum : ms millisecondes de son, d'une certaine force.
func hum(ms int, amp float64) []int16 {
	out := make([]int16, rate*ms/1000)
	for i := range out {
		out[i] = int16(amp*32767*math.Sin(float64(i)/9)*0.9 + amp*3000*(rand.Float64()-.5))
	}
	return out
}

func join(parts ...[]int16) (out []int16) {
	for _, p := range parts {
		out = append(out, p...)
	}
	return out
}

func run(e *ear, s []int16) (stopped int) {
	for i := 0; i+frameSize <= len(s); i += frameSize {
		if e.hear(s[i : i+frameSize]) {
			return i * 1000 / rate
		}
	}
	return -1
}

func TestEar(t *testing.T) {
	quiet := 0.002
	var e ear
	if at := run(&e, join(hum(600, quiet), hum(1500, 0.1), hum(3000, quiet))); at < 3300 || at > 3800 || e.verdict(false) != nil {
		t.Errorf("phrase simple : arrêt à %d ms, %v", at, e.verdict(false))
	}
	// Une hésitation d'une seconde ne coupe pas la phrase.
	e = ear{}
	if at := run(&e, join(hum(600, quiet), hum(800, 0.1), hum(1000, quiet), hum(800, 0.1), hum(3000, quiet))); at < 4400 {
		t.Errorf("coupé pendant une hésitation : %d ms", at)
	}
	// Le jeu qui s'entend dans le micro ne passe pas pour une voix, et n'empêche pas la fin.
	e = ear{}
	if at := run(&e, join(hum(1000, 0.02), hum(1500, 0.2), hum(3000, 0.02))); at < 3600 || at > 4300 {
		t.Errorf("avec du bruit : arrêt à %d ms", at)
	}
	e = ear{}
	if at := run(&e, hum(12000, quiet)); at < 7000 || at > 9000 || e.verdict(false) == nil {
		t.Errorf("personne ne parle : arrêt à %d ms", at)
	}
	if e.verdict(true) != nil {
		t.Error("une voix faible doit être donnée à Whisper quand la personne dit que c’est fini")
	}
	// Un clic de souris n'est pas un mot.
	e = ear{}
	if run(&e, join(hum(1000, quiet), hum(100, 0.3), hum(2500, quiet))) != -1 {
		t.Error("arrêté sur un clic")
	}
	e = ear{}
	run(&e, make([]int16, rate*2))
	if err := e.verdict(true); err == nil || !strings.Contains(err.Error(), "aucun son") {
		t.Errorf("micro muet : %v", err)
	}
}

func TestClean(t *testing.T) {
	for in, want := range map[string]string{
		"\n Ouvre Spotify\n et ferme Chrome.\n": "Ouvre Spotify et ferme Chrome.",
		" [Musique] ":                           "",
		" ... ":                                 "",
		"Sous-titres réalisés par la communauté d'Amara.org": "",
		"(rires) Coupe mon micro.":                           "Coupe mon micro.",
	} {
		if got := clean(in); got != want {
			t.Errorf("%q : %q, attendu %q", in, got, want)
		}
	}
}

func TestPrompt(t *testing.T) {
	p := prompt(i18n.French, []string{"Écran de\nfin", "x", strings.Repeat("a", 50), "Discord"})
	if !strings.HasPrefix(p, "Écran de fin, Discord. Hune,") || strings.Contains(p, "\n") {
		t.Errorf("%q", p)
	}
	if len([]rune(prompt(i18n.English, make([]string, 0)))) == 0 || len([]rune(prompt(i18n.French, strings.Fields(strings.Repeat("Programme ", 200))))) > maxNames+400 {
		t.Error("trop long pour Whisper")
	}
}

// fakeMic lit un son préparé, plus vite que dans la vraie vie.
type fakeMic struct {
	left   []int16
	closed *atomic.Bool
}

func (f *fakeMic) Read() ([]int16, error) {
	time.Sleep(200 * time.Microsecond)
	if len(f.left) < frameSize {
		return make([]int16, frameSize), nil
	}
	part := f.left[:frameSize]
	f.left = f.left[frameSize:]
	return part, nil
}
func (f *fakeMic) Close() { f.closed.Store(true) }

func module(t *testing.T, sound []int16) (*Module, *atomic.Bool) {
	t.Helper()
	i18n.Set(i18n.French)
	closed := new(atomic.Bool)
	installed := false
	m := New(filepath.Join(t.TempDir(), "voice.json"), Deps{Local: true,
		Whisper: func(string) (Files, bool) { return Files{}, installed },
		Install: func(_ context.Context, _ string, step func(string, float64)) error {
			step("x", 0.5)
			installed = true
			return nil
		},
	})
	m.open = func(string) (mic, error) { return &fakeMic{left: sound, closed: closed}, nil }
	m.write = func(context.Context, []int16, string) (string, error) { return "Range tout.", nil }
	return m, closed
}

func until(t *testing.T, m *Module, what string, ok func(State) bool) State {
	t.Helper()
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end); time.Sleep(time.Millisecond) {
		if st := m.State(); ok(st) {
			return st
		}
	}
	t.Fatalf("%s : %+v", what, m.State())
	return State{}
}

func TestSession(t *testing.T) {
	phrase := join(hum(500, 0.002), hum(1000, 0.1), hum(3000, 0.002))
	m, closed := module(t, phrase)
	if _, err := m.Toggle("p1"); err == nil {
		t.Fatal("écoute sans avoir été activé")
	}
	if err := m.Install("precise"); err != nil {
		t.Fatal(err)
	}
	until(t, m, "installation", func(s State) bool { return s.Phase == idle && s.On })
	if s := New(m.path, m.deps).s; !s.On || s.Model != "precise" {
		t.Fatalf("pas gardé : %+v", s)
	}

	if _, err := m.Toggle("p1"); err != nil {
		t.Fatal(err)
	}
	st := until(t, m, "phrase", func(s State) bool { return s.Ready })
	if !closed.Load() {
		t.Error("le micro est resté ouvert")
	}
	if _, ok := m.Take(st.ID, "p2"); ok {
		t.Error("donnée à une autre page")
	}
	if text, ok := m.Take(st.ID, "p1"); !ok || text != "Range tout." {
		t.Errorf("%q %v", text, ok)
	}
	if _, ok := m.Take(st.ID, "p1"); ok {
		t.Error("donnée deux fois")
	}
}

func TestStopAndCancel(t *testing.T) {
	m, closed := module(t, hum(1e6, 0.1)) // quelqu'un qui parle sans fin
	_ = m.Install("fast")
	until(t, m, "installation", func(s State) bool { return s.On })
	shown := make(chan bool, 1)
	m.deps.ShowPanel = func() { shown <- true }

	if _, err := m.Shortcut(); err != nil {
		t.Fatal(err)
	}
	<-shown
	if st := m.State(); st.Target != Panel {
		t.Fatalf("%+v", st)
	}
	time.Sleep(20 * time.Millisecond)
	if _, err := m.Shortcut(); err != nil { // deuxième appui : c'est fini
		t.Fatal(err)
	}
	until(t, m, "deuxième appui", func(s State) bool { return s.Ready })

	closed.Store(false)
	_, _ = m.Shortcut()
	m.Cancel()
	if st := m.State(); st.Phase != idle || st.Ready {
		t.Fatalf("%+v", st)
	}
	time.Sleep(30 * time.Millisecond)
	if st := m.State(); st.Ready || st.Error != "" || !closed.Load() {
		t.Fatalf("annulé, mais : %+v, micro fermé %v", st, closed.Load())
	}

	m.write = func(context.Context, []int16, string) (string, error) { return "", errors.New("raté") }
	_, _ = m.Shortcut()
	time.Sleep(40 * time.Millisecond)
	_, _ = m.Shortcut()
	if st := until(t, m, "erreur", func(s State) bool { return s.Phase == idle }); st.Error != "raté" {
		t.Fatalf("%+v", st)
	}
}

// La page Assistant que l'on regarde reçoit la phrase ; cachée ou fermée, c'est le panneau.
func TestTarget(t *testing.T) {
	m, _ := module(t, hum(1e6, 0.1))
	_ = m.Install("fast")
	until(t, m, "installation", func(s State) bool { return s.On })
	ctx, leave := context.WithCancel(context.Background())
	gone := make(chan bool)
	go func() { m.wait(ctx, m.State().V, "p1", true); close(gone) }()
	time.Sleep(20 * time.Millisecond)
	_, _ = m.Shortcut()
	if st := m.State(); st.Target != "p1" {
		t.Fatalf("%+v", st)
	}
	m.Cancel()
	leave()
	<-gone
	ctx, leave = context.WithCancel(context.Background())
	leave()
	m.wait(ctx, m.State().V, "p1", true)
	_, _ = m.Shortcut()
	if st := m.State(); st.Target != Panel {
		t.Fatalf("%+v", st)
	}
	m.Cancel()
}

func TestNeverFromAfar(t *testing.T) {
	m, _ := module(t, nil)
	m.deps.Local = false
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	for path, body := range map[string]string{"/api/voice/toggle": `{"client":"x"}`, "/api/voice/install": `{"model":"fast"}`} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", path, strings.NewReader(body)))
		if w.Code != http.StatusConflict {
			t.Errorf("%s : %d", path, w.Code)
		}
	}
}

// Avec le vrai Whisper : HUNE_TEST_WHISPER=dossier contenant whisper-cli et les modèles.
func TestRealWhisper(t *testing.T) {
	dir := os.Getenv("HUNE_TEST_WHISPER")
	if dir == "" {
		t.Skip("HUNE_TEST_WHISPER absent")
	}
	checkRealWhisper(t, func(string) (Files, bool) {
		return Files{Dir: dir, CLI: filepath.Join(dir, "whisper-cli"), Model: "ggml-base.bin", VAD: "silero-v6.2.0.bin"}, true
	})
}

func checkRealWhisper(t *testing.T, files func(string) (Files, bool)) {
	i18n.Set(i18n.French)
	m := New(filepath.Join(t.TempDir(), "voice.json"), Deps{Whisper: files, Names: func(context.Context) []string { return []string{"Écran de fin"} }})
	b, err := os.ReadFile(filepath.Join("testdata", "fond-bleu.wav"))
	if err != nil {
		t.Fatal(err)
	}
	b = b[len(b)-(len(b)-78)/2*2:] // l'en-tête écrit par ffmpeg
	samples := make([]int16, len(b)/2)
	for i := range samples {
		samples[i] = int16(uint16(b[2*i]) | uint16(b[2*i+1])<<8)
	}
	start := time.Now()
	text, err := m.transcribe(context.Background(), samples, "fast")
	t.Logf("%q en %v", text, time.Since(start))
	if err != nil || !strings.Contains(text, "fond bleu et violet") {
		t.Fatalf("%q %v", text, err)
	}
	if text, err := m.transcribe(context.Background(), hum(4000, 0.05), "fast"); err != nil || text != "" {
		t.Errorf("un bruit a donné %q, %v", text, err)
	}
	f, _ := files("fast")
	if left, _ := filepath.Glob(filepath.Join(f.Dir, "voice-*")); len(left) > 0 {
		t.Errorf("la voix est restée sur le disque : %v", left)
	}
}
