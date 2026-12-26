package challenge

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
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
	m := New(file, "cle", nil)
	now := time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)
	m.now = func() time.Time { return now }
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	if m.Press("boss", 1, "", "") == nil || m.Press("death", 1, "", "") == nil {
		t.Error("rien n'est encore compté")
	}
	counters := []Counter{{ID: "death", Name: "Morts", Value: 99}, {ID: "win", Name: "Victoires", Keep: true}}
	games := []Game{{ID: "a", Name: " Dark  Souls ", Total: 2, Done: 50}, {ID: "b", Name: "Elden Ring", Total: 207}}
	must(m.Set(Patch{Unit: ptr("gardiens"), Games: &games, Counters: &counters}))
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
	must(m.Press("win", 3, "", ""))
	must(m.Press("clock", 1, "", ""))
	now = now.Add(90 * time.Second)
	// Changer la liste des jeux garde les compteurs, même tapés entre-temps.
	games = []Game{{ID: "b", Name: "Elden Ring", Total: 207}, {ID: "a", Name: "Dark Souls", Total: 2}}
	must(m.Set(Patch{Games: &games}))
	v, _, _ := m.shown()
	if v.Games[1].Done != 2 || v.Games[0].Done != 1 || v.Current != "a" || v.Counters[0].Value != 1 || v.Last != "" || v.ElapsedMs != 90_000 || !v.Running {
		t.Fatalf("%+v", v)
	}
	m.Close() // PC éteint : le chrono s'arrête
	now = now.Add(9 * time.Hour)
	again := New(file, "cle", nil)
	again.now = m.now
	if v, _, _ = again.shown(); v.ElapsedMs != 90_000 || v.Running || v.Games[1].Done != 2 {
		t.Fatalf("relu : %+v", v)
	}
	must(again.Press("attempt", 1, "", ""))
	if c := again.Current(); c.Attempt != 2 || c.Counters[0].Value != 0 || c.Counters[1].Value != 3 || c.Games[1].Done != 0 || c.ElapsedMs != 0 || c.Unit != "gardiens" || c.Current != "b" {
		t.Fatalf("%+v", c)
	}
	for _, bad := range []Patch{
		{Unit: ptr(strings.Repeat("a", 21))}, {Look: &Look{Accent: "red"}},
		{Counters: &[]Counter{{ID: "clock", Name: "x"}}}, {Counters: &[]Counter{{ID: "a"}}}, {Blocks: &[]Block{{ID: "a", Kind: "script", Size: 100}}},
		{Blocks: &[]Block{{ID: "a", Kind: "text", Size: 100, At: &Place{X: 0.9, W: 0.5, H: 0.1}}}}, {Blocks: &[]Block{{ID: "a", Kind: "image", Size: 100, Ratio: 1, Image: "https://pirate.example/x.png"}}}, {Games: &[]Game{{ID: "a"}}},
		{Games: &[]Game{{ID: "a", Name: "x", Image: "https://pirate.example/x.jpg"}}}, {Games: &[]Game{{ID: "a", Name: "x"}, {ID: "a", Name: "y"}}},
	} {
		if again.Set(bad) == nil {
			t.Errorf("accepté : %+v", bad)
		}
	}
}

func TestPageNeedsItsKey(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "challenge.json"), "cle", nil)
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
	if err := m.Set(Patch{Counters: &[]Counter{{ID: "death", Name: "Morts"}}}); err != nil {
		t.Fatal(err)
	}
	if err := wsjson.Read(t.Context(), conn, &v); err != nil {
		t.Fatal(err)
	}
	if err := m.Press("death", 1, "", ""); err != nil {
		t.Fatal(err)
	}
	if err := wsjson.Read(t.Context(), conn, &v); err != nil || v.Counters[0].Value != 1 {
		t.Fatalf("%+v %v", v, err)
	}
}

// Hune arrêté net ou PC en veille : seul le temps vraiment joué compte.
func TestClockSurvivesACrashAndASleep(t *testing.T) {
	file := filepath.Join(t.TempDir(), "challenge.json")
	now := time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)
	open := func() *Module {
		m := New(file, "cle", nil)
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

// Le défi des premiers essais n'avait ni blocs ni compteurs libres : il se retrouve tel quel.
func TestReadsTheFirstForm(t *testing.T) {
	file := filepath.Join(t.TempDir(), "challenge.json")
	old := `{"title":"Immortal Run","subtitle":"Tous les DLC","rule":"Sans mourir","games":[{"id":"a","name":"Dark Souls","done":3,"total":26}],"current":"a","last":"Iudex","attempt":21,"deaths":4,"hide":["clock"],"look":{"background":"#0b0b0a","opacity":70,"accent":"#d9b45b","serif":false,"radius":40}}`
	if err := os.WriteFile(file, []byte(old), 0o600); err != nil {
		t.Fatal(err)
	}
	m := New(file, "cle", nil)
	defer m.Close()
	c := m.Current()
	kinds := ""
	for _, b := range c.Blocks {
		kinds += b.Kind + " "
	}
	if kinds != "title text text game attempt last total counter " || c.Blocks[0].Text != "Immortal Run" || c.Counters[0].Value != 4 || c.Attempt != 21 || c.Games[0].Done != 3 || c.Look.Font != "sans" || c.Shows("clock") {
		t.Fatalf("%s %+v", kinds, c)
	}
	if err := m.Set(Patch{Blocks: &[]Block{}}); err != nil { // tout enlever reste possible
		t.Fatal(err)
	}
	if again := New(file, "cle", nil); len(again.Current().Blocks) != 0 {
		t.Error("les blocs enlevés sont revenus")
	}
}

func TestPicture(t *testing.T) {
	file := filepath.Join(t.TempDir(), "challenge.json")
	m := New(file, "cle", nil)
	mux := http.NewServeMux()
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	get := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		return w
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 60, 30))); err != nil {
		t.Fatal(err)
	}
	data := base64.StdEncoding.EncodeToString(buf.Bytes())
	for _, bad := range []string{"data:image/svg+xml;base64," + data, "data:image/jpeg;base64," + data, "https://pirate.example/x.png", "data:image/png;base64,AAAA"} {
		if m.setPicture(bad) == nil {
			t.Errorf("accepté : %.30s", bad)
		}
	}
	if err := m.setPicture("data:image/png;base64," + data); err != nil {
		t.Fatal(err)
	}
	if w := get("/challenge-obs/image?k=cle"); w.Code != 200 || w.Header().Get("Content-Type") != "image/png" || !bytes.Equal(w.Body.Bytes(), buf.Bytes()) {
		t.Errorf("%d %v", w.Code, w.Header())
	}
	if get("/challenge-obs/image?k=non").Code != 404 {
		t.Error("image donnée sans la clé")
	}
	if p := New(file, "cle", nil).Current().Picture; p.Ratio != 2 || p.ID == "" {
		t.Errorf("relue : %+v", p)
	}
	if err := m.setPicture(""); err != nil || get("/challenge-obs/image?k=cle").Code != 404 {
		t.Error("image encore là")
	}
}

func TestPageHoldsTheDrawing(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "challenge.json"), "cle", nil)
	mux := http.NewServeMux()
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", "/challenge-obs?k=cle", nil))
	page := w.Body.String()
	if strings.Contains(page, "__") || strings.Contains(page, "\nexport ") || !strings.Contains(page, "function drawPanel(") || !strings.Contains(page, "Bangers-Regular.ttf") {
		t.Error("page incomplète")
	}
}
