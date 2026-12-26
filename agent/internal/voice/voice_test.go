package voice

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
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

func run(e *ear, s []int16) {
	for i := 0; i+frameSize <= len(s); i += frameSize {
		e.hear(s[i : i+frameSize])
	}
}

func TestEar(t *testing.T) {
	quiet := 0.002
	var e ear
	run(&e, join(hum(600, quiet), hum(1500, 0.1), hum(500, quiet)))
	if e.voiced < 28 || e.voiced > 32 || e.quiet < 9 || e.speaking() || e.verdict(false) != nil {
		t.Errorf("phrase simple : %+v, %v", e, e.verdict(false))
	}
	// Le jeu qui s'entend dans le micro ne passe pas pour une voix.
	e = ear{}
	run(&e, join(hum(1000, 0.02), hum(1500, 0.2), hum(1000, 0.02)))
	if e.voiced < 28 || e.voiced > 32 || e.quiet < 18 {
		t.Errorf("avec du bruit : %+v", e)
	}
	e = ear{}
	run(&e, hum(9000, quiet))
	if e.voiced != 0 || e.verdict(false) == nil {
		t.Errorf("personne ne parle : %+v", e)
	}
	if e.verdict(true) != nil {
		t.Error("une voix faible doit être écrite quand la personne dit que c’est fini")
	}
	// Un clic de souris n'est pas un mot.
	e = ear{}
	run(&e, join(hum(1000, quiet), hum(100, 0.3), hum(2500, quiet)))
	if e.verdict(false) == nil {
		t.Error("un clic pris pour un mot")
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
		" ... ":                                 "",
		"Без потфеля.":                          "", // rien compris : il change parfois de langue
		"Mets « Été » à 30%":                    "Mets « Été » à 30%",
	} {
		if got := clean(in); got != want {
			t.Errorf("%q : %q, attendu %q", in, got, want)
		}
	}
}

func TestGoesOn(t *testing.T) {
	for text, want := range map[string]bool{
		"Ouvre Spotify et": true, "Prépare mon live avec le titre": true, "Rappelle-moi": true, "Coupe mon micro,": true, "Mets le": true,
		"Range tout.": false, "Il me reste combien de place ?": false, "Oui": false, "Mets Discord à 30%.": false, "": false,
	} {
		if goesOn(text, i18n.French) != want {
			t.Errorf("%q : %v", text, !want)
		}
	}
	if !goesOn("Open Spotify and", i18n.English) || goesOn("Tidy everything up.", i18n.English) {
		t.Error("anglais")
	}
}

func TestHotWords(t *testing.T) {
	got := hotWords(i18n.French, []string{"Écran de\nfin", "x", strings.Repeat("a", 50), "Discord", "Jeu / caméra : 2 #1 @3", "日本"})
	if !strings.HasSuffix(got, "/Pause/Écran de fin/Jeu caméra 2 1 3") {
		t.Errorf("%q", got)
	}
}

// fakeMic lit un son préparé, plus vite que dans la vraie vie.
type fakeMic struct {
	left   []int16
	pace   time.Duration
	closed *atomic.Bool
}

func (f *fakeMic) Read() ([]int16, error) {
	time.Sleep(f.pace)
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
	installed := new(atomic.Bool)
	m := New(filepath.Join(t.TempDir(), "voice.json"), Deps{Local: true})
	m.open = func(string) (mic, error) {
		return &fakeMic{left: sound, pace: 200 * time.Microsecond, closed: closed}, nil
	}
	m.eng.command = func() (*exec.Cmd, error) { return nil, errors.New("pas pendant les essais") }
	m.write = func([]int16, string) (string, error) { return "Range tout.", nil }
	m.installed = installed.Load
	m.install = func(_ context.Context, progress func(float64)) error {
		progress(0.5)
		installed.Store(true)
		return nil
	}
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
	if err := m.Activate(); err != nil {
		t.Fatal(err)
	}
	until(t, m, "installation", func(s State) bool { return s.Phase == idle && s.On })
	if s := New(m.path, m.deps).s; !s.On {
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
	_ = m.Activate()
	until(t, m, "installation", func(s State) bool { return s.On })
	shown := make(chan bool, 1)
	m.deps.ShowPanel = func() error { shown <- true; return nil }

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

	m.write = func([]int16, string) (string, error) { return "", errors.New("raté") }
	_, _ = m.Shortcut()
	time.Sleep(40 * time.Millisecond)
	_, _ = m.Shortcut()
	if st := until(t, m, "erreur", func(s State) bool { return s.Phase == idle }); st.Error != "raté" {
		t.Fatalf("%+v", st)
	}
}

// Un moteur qui ne répond pas à temps : une erreur, et le micro se rallume.
func TestSlowEngine(t *testing.T) {
	m, _ := module(t, join(hum(1000, 0.1), hum(3000, 0.002)))
	_ = m.Activate()
	until(t, m, "installation", func(s State) bool { return s.On })
	m.maxSession = 300 * time.Millisecond
	m.write = func([]int16, string) (string, error) {
		time.Sleep(400 * time.Millisecond)
		return "", errors.New("trop lent")
	}
	if _, err := m.Toggle("p1"); err != nil {
		t.Fatal(err)
	}
	if st := until(t, m, "fin", func(s State) bool { return s.Phase == idle }); st.Error == "" || st.Ready {
		t.Fatalf("%+v", st)
	}
	if _, err := m.Toggle("p1"); err != nil {
		t.Fatalf("micro resté bloqué : %v", err)
	}
	m.Cancel()
}

// La page Assistant que l'on regarde reçoit la phrase ; cachée ou fermée, c'est le panneau.
func TestTarget(t *testing.T) {
	m, _ := module(t, hum(1e6, 0.1))
	_ = m.Activate()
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
	for path, body := range map[string]string{"/api/voice/toggle": `{"client":"x"}`, "/api/voice/install": `{}`} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", path, strings.NewReader(body)))
		if w.Code != http.StatusConflict {
			t.Errorf("%s : %d", path, w.Code)
		}
	}
}

// listenTo joue un son et dit quand l'écoute s'est arrêtée, en millisecondes de son.
func listenTo(t *testing.T, sound []int16, write func(ms int) string) (int, heard, error) {
	t.Helper()
	m, _ := module(t, nil)
	m.write = func(s []int16, _ string) (string, error) { return write(len(s) * 1000 / rate), nil }
	m.open = func(string) (mic, error) {
		return &fakeMic{left: sound, pace: 100 * time.Microsecond, closed: new(atomic.Bool)}, nil
	}
	h, err := m.listen(t.Context(), 0, make(chan struct{}), "", func() string { return "" }, func() {})
	return len(h.samples) * 1000 / rate, h, err
}

func TestEndOfPhrase(t *testing.T) {
	quiet := 0.002
	say := func(text string) func(int) string { return func(int) string { return text } }
	at, h, err := listenTo(t, join(hum(600, quiet), hum(1500, 0.1), hum(4000, quiet)), say("Range tout."))
	if err != nil || !h.written || h.text != "Range tout." || at < 2700 || at > 3100 {
		t.Errorf("phrase finie : arrêt à %d ms, %v, %+v", at, err, h.text)
	}
	// La phrase attend une suite : on laisse le temps de réfléchir.
	parts := join(hum(600, quiet), hum(800, 0.1), hum(1300, quiet), hum(800, 0.1), hum(4000, quiet))
	at, h, _ = listenTo(t, parts, func(ms int) string {
		if ms < 3000 {
			return "Ouvre Spotify et"
		}
		return "Ouvre Spotify et ferme Chrome."
	})
	if h.text != "Ouvre Spotify et ferme Chrome." || at < 4000 || at > 4600 {
		t.Errorf("coupé pendant une hésitation : %d ms, %q", at, h.text)
	}
	// Le jeu dans les enceintes : pas un silence, mais la phrase ne change plus.
	if at, h, _ = listenTo(t, hum(20000, 0.1), say("Coupe mon micro.")); h.text != "Coupe mon micro." || !h.written || at > 6000 {
		t.Errorf("avec le son du jeu : %d ms, %q", at, h.text)
	}
	// Du bruit et pas un mot : ne pas écouter 25 secondes.
	if at, h, _ = listenTo(t, hum(20000, 0.1), say("")); h.text != "" || at > 10000 {
		t.Errorf("du bruit : %d ms", at)
	}
	if at, _, err = listenTo(t, hum(20000, quiet), say("")); err == nil || at > 9000 {
		t.Errorf("personne : %d ms, %v", at, err)
	}
}

// Le panneau ne s'ouvre pas : Hune n'écoute pas dans le vide.
func TestNoPanel(t *testing.T) {
	m, closed := module(t, hum(1e6, 0.1))
	_ = m.Activate()
	until(t, m, "installation", func(s State) bool { return s.On })
	m.deps.ShowPanel = func() error { return errors.New("carré noir") }
	_, _ = m.Shortcut()
	until(t, m, "arrêt", func(s State) bool { return s.Phase == idle })
	for end := time.Now().Add(time.Second); !closed.Load(); time.Sleep(time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("le micro est resté ouvert")
		}
	}
}

// L'essai des Réglages : on peut se réécouter, puis le son disparaît à l'écoute suivante.
func TestTrial(t *testing.T) {
	m, _ := module(t, join(hum(500, 0.002), hum(1000, 0.1), hum(3000, 0.002)))
	_ = m.Activate()
	until(t, m, "installation", func(s State) bool { return s.On })
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	sound := func() *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/voice/trial", nil))
		return w
	}
	_, _ = m.Toggle("trial-1")
	st := until(t, m, "phrase", func(s State) bool { return s.Ready })
	if st.Peak < 0.5 || st.Partial != "" {
		t.Errorf("%+v", st)
	}
	if w := sound(); w.Code != 200 || !strings.HasPrefix(w.Body.String(), "RIFF") {
		t.Errorf("%d", w.Code)
	}
	_, _ = m.Toggle("p1")
	until(t, m, "phrase", func(s State) bool { return s.Ready })
	if w := sound(); w.Code != http.StatusNotFound {
		t.Error("la voix d’une vraie demande est restée en mémoire")
	}
}

func TestDownload(t *testing.T) {
	const all = "bonjour tout le monde"
	sha := "%x"
	var ranges []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ranges = append(ranges, r.Header.Get("Range"))
		http.ServeContent(w, r, "x", time.Time{}, strings.NewReader(all))
	}))
	defer srv.Close()
	sha = fmt.Sprintf(sha, sha256.Sum256([]byte(all)))
	dest := filepath.Join(t.TempDir(), "x")
	_ = os.WriteFile(dest+".part", []byte(all[:7]), 0o600) // coupé la dernière fois
	if err := download(t.Context(), srv.URL, dest, file{"x", sha, int64(len(all))}, func(int64) {}); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(dest); string(b) != all || ranges[0] != "bytes=7-" {
		t.Errorf("%q %q", b, ranges)
	}
	bad := dest + "2"
	if err := download(t.Context(), srv.URL, bad, file{"x", strings.Repeat("0", 64), int64(len(all))}, func(int64) {}); err == nil {
		t.Error("fichier différent accepté")
	}
	if left, _ := filepath.Glob(bad + "*"); len(left) > 0 {
		t.Errorf("laissé : %q", left)
	}
}

// Une voix normale touche le maximum un instant ; un micro réglé trop fort y reste.
func TestClipped(t *testing.T) {
	sound := make([]int16, rate)
	sound[10], sound[20] = math.MaxInt16, math.MinInt16
	if clipped(sound) {
		t.Error("deux pointes ne font pas un micro trop fort")
	}
	for i := range rate / 50 {
		sound[i] = math.MaxInt16
	}
	if !clipped(sound) {
		t.Error("un son coupé en haut doit être signalé")
	}
}
