package live

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func planModule(path string) *Module {
	return New(path, Deps{
		Procs:   func() []ProcInfo { return nil },
		Metrics: func() (float64, float64) { return 0, 0 },
		Game:    func(context.Context) *Game { return nil },
		Risk:    func() string { return "low" },
		Twitch:  &fakeTwitch{},
	})
}

func call(m *Module, method, path, body string) int {
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
	return rec.Code
}

func TestFavoritesFollowRenamesAndRestarts(t *testing.T) {
	path := filepath.Join(t.TempDir(), "live.json")
	m := planModule(path)
	for _, scene := range []string{"En jeu", "Pause", "En jeu"} { // deux fois la même : une seule étoile
		if code := call(m, "PUT", "/api/live/obs/favorite", `{"scene":"`+scene+`","on":true}`); code != http.StatusNoContent {
			t.Fatal(code)
		}
	}
	m.renameFavorite("Pause", "Je reviens")
	m = planModule(path)
	if got := m.favorites(); !slices.Equal(got, []string{"Je reviens", "En jeu"}) {
		t.Fatal(got)
	}
	call(m, "PUT", "/api/live/obs/favorite", `{"scene":"En jeu","on":false}`)
	if got := m.favorites(); !slices.Equal(got, []string{"Je reviens"}) {
		t.Fatal(got)
	}
}

func TestDescriptionGoesWithTheAnnouncement(t *testing.T) {
	path := filepath.Join(t.TempDir(), "live.json")
	if code := call(planModule(path), "PUT", "/api/live/description", `{"description":" Soirée chill "}`); code != http.StatusNoContent {
		t.Fatal(code)
	}
	m := planModule(path)
	if got := m.Overview(t.Context()).Description; got != "Soirée chill" {
		t.Fatalf("après un redémarrage : %q", got)
	}
	if got := m.desc.current(time.Now().Add(25 * time.Hour)); got != "" {
		t.Fatalf("trop vieille, elle ne doit plus partir : %q", got)
	}
	if code := call(m, "PUT", "/api/live/description", `{"description":"`+strings.Repeat("é", 501)+`"}`); code != http.StatusBadRequest {
		t.Fatal(code)
	}
	for _, c := range [][3]string{
		{"En live !", "Soirée chill", "En live !\n\nSoirée chill"},
		{"En live !", "", "En live !"},
		{"{description} : viens !", "Soirée chill", "Soirée chill : viens !"},
		{"En live !\n{description}", "", "En live !"},
	} {
		if got := withDescription(c[0], c[1]); got != c[2] {
			t.Errorf("%q + %q = %q", c[0], c[1], got)
		}
	}
}
