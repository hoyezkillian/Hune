package challenge

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
)

func ptr[T any](v T) *T { return &v }

func TestCounters(t *testing.T) {
	file := filepath.Join(t.TempDir(), "challenge.json")
	m := New(file, "cle")
	now := time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)
	m.now = func() time.Time { return now }
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	if m.Press("boss", 1, "", "") == nil || m.Ready() {
		t.Error("sans jeu, rien à compter")
	}
	games := []Game{{ID: "a", Name: " Dark  Souls ", Total: 2, Done: 50}, {ID: "b", Name: "Elden Ring", Total: 207}}
	must(m.Set(Patch{Title: ptr("Immortal Run"), Games: &games}))
	if c := m.Current(); c.Current != "a" || c.Games[0].Done != 0 || c.Games[0].Name != "Dark Souls" {
		t.Fatalf("%+v", c)
	}
	for _, name := range []string{"Iudex", "Vordt", "Trop"} { // jamais plus que le total
		must(m.Press("boss", 1, "", name))
	}
	must(m.Press("boss", 1, "b", ""))
	must(m.Press("death", 1, "", ""))
	must(m.Press("death", -5, "", ""))
	must(m.Press("death", 1, "", ""))
	must(m.Press("clock", 1, "", ""))
	now = now.Add(90 * time.Second)
	// Changer la liste des jeux garde les compteurs, même tapés entre-temps.
	games = []Game{{ID: "b", Name: "Elden Ring", Total: 207}, {ID: "a", Name: "Dark Souls", Total: 2}}
	must(m.Set(Patch{Games: &games}))
	v, _, _ := m.shown()
	if v.Games[1].Done != 2 || v.Games[0].Done != 1 || v.Current != "a" || v.Deaths != 1 || v.Last != "" || v.ElapsedMs != 90_000 || !v.Running {
		t.Fatalf("%+v", v)
	}
	m.Close() // PC éteint : le chrono s'arrête
	now = now.Add(9 * time.Hour)
	again := New(file, "cle")
	again.now = m.now
	if v, _, _ = again.shown(); v.ElapsedMs != 90_000 || v.Running || v.Games[1].Done != 2 {
		t.Fatalf("relu : %+v", v)
	}
	must(again.Press("attempt", 1, "", ""))
	if c := again.Current(); c.Attempt != 2 || c.Deaths != 0 || c.Games[1].Done != 0 || c.ElapsedMs != 0 || c.Title != "Immortal Run" || c.Current != "b" {
		t.Fatalf("%+v", c)
	}
	for _, bad := range []Patch{
		{Title: ptr(strings.Repeat("a", 61))}, {Look: &Look{Accent: "red"}}, {Games: &[]Game{{ID: "a"}}},
		{Games: &[]Game{{ID: "a", Name: "x", Image: "https://pirate.example/x.jpg"}}}, {Games: &[]Game{{ID: "a", Name: "x"}, {ID: "a", Name: "y"}}},
	} {
		if again.Set(bad) == nil {
			t.Errorf("accepté : %+v", bad)
		}
	}
}

func TestPageNeedsItsKey(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "challenge.json"), "cle")
	mux := http.NewServeMux()
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	srv := httptest.NewServer(mux)
	defer srv.Close()
	for path, want := range map[string]int{"/challenge-obs": 404, "/challenge-obs?k=non": 404, "/api/challenge/overlay?k=non": 404, "/challenge-obs?k=cle": 200} {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != want {
			t.Errorf("%s : %d", path, res.StatusCode)
		}
	}
	conn, _, err := websocket.Dial(t.Context(), "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/challenge/overlay?k=cle&id=x", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.CloseNow()
	var v view
	if err := wsjson.Read(t.Context(), conn, &v); err != nil || !m.Open("x") {
		t.Fatal(err)
	}
	if err := m.Press("death", 1, "", ""); err != nil {
		t.Fatal(err)
	}
	if err := wsjson.Read(t.Context(), conn, &v); err != nil || v.Deaths != 1 {
		t.Fatalf("%+v %v", v, err)
	}
}

// Hune arrêté net ou PC en veille : seul le temps vraiment joué compte.
func TestClockSurvivesACrashAndASleep(t *testing.T) {
	file := filepath.Join(t.TempDir(), "challenge.json")
	now := time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)
	open := func() *Module {
		m := New(file, "cle")
		m.now = func() time.Time { return now }
		return m
	}
	m := open()
	defer m.Close()
	check := func(m *Module, what string, ms int64, running bool) {
		t.Helper()
		if v, _, _ := m.shown(); v.ElapsedMs != ms || v.Running != running {
			t.Errorf("%s : %d ms, en marche %v", what, v.ElapsedMs, v.Running)
		}
	}
	if err := m.Press("clock", 1, "", ""); err != nil {
		t.Fatal(err)
	}
	for range 10 {
		now = now.Add(clockNote)
		m.noteClock()
	}
	check(m, "cinq minutes", 300_000, true)
	_, before, _ := m.shown()
	now = now.Add(8 * time.Hour) // veille
	check(m, "au réveil", 300_000, true)
	m.noteClock()
	if _, after, _ := m.shown(); after == before {
		t.Error("la page d'OBS garde le temps de la veille")
	}
	now = now.Add(clockNote)
	m.noteClock()
	now = now.Add(10 * time.Second)
	check(m, "après la veille", 340_000, true)

	// Sans Close : coupure de courant, dix secondes après la dernière note.
	now = now.Add(time.Hour)
	again := open()
	defer again.Close()
	check(again, "après la coupure", 330_000, false)
	if err := again.Press("clock", 1, "", ""); err != nil {
		t.Fatal(err)
	}
	now = now.Add(time.Second)
	check(again, "reparti", 331_000, true)
}
