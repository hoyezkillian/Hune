package reminders

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fresh(t *testing.T) (*Module, *time.Time, *[]Rung) {
	t.Helper()
	now := time.Date(2026, 12, 26, 19, 0, 0, 0, time.Local)
	m := New(filepath.Join(t.TempDir(), "reminders.json"))
	m.now = func() time.Time { return now }
	var rung []Rung
	m.OnRing = func(r Rung) { rung = append(rung, r) }
	return m, &now, &rung
}

func TestRingsOnceAndWaits(t *testing.T) {
	m, now, rung := fresh(t)
	if err := m.Create("  lancer\x00 le\nlive ", now.Add(time.Hour), ""); err != nil {
		t.Fatal(err)
	}
	m.ring()
	if len(*rung) != 0 {
		t.Fatal("trop tôt")
	}
	*now = now.Add(time.Hour)
	m.ring()
	m.ring()
	if len(*rung) != 1 || (*rung)[0].Text != "lancer le live" || (*rung)[0].Late() {
		t.Fatalf("%+v", *rung)
	}
	// Après un redémarrage, il attend toujours une réponse, sans sonner à nouveau.
	again := New(m.path)
	again.now, again.OnRing = m.now, m.OnRing
	again.ring()
	if len(*rung) != 1 || len(again.Rung()) != 1 {
		t.Fatalf("%+v", again.d)
	}
	if err := again.Snooze((*rung)[0].ID, 10*time.Minute); err != nil {
		t.Fatal(err)
	}
	*now = now.Add(10 * time.Minute)
	again.ring()
	if len(*rung) != 2 {
		t.Fatal("« Dans 10 min » n'a pas sonné")
	}
	if err := again.Remove((*rung)[1].ID); err != nil || len(again.Rung()) != 0 {
		t.Fatal(err, again.d)
	}
	if again.Remove("x") == nil {
		t.Error("rappel inconnu accepté")
	}
}

func TestMissedWhileClosed(t *testing.T) {
	m, now, rung := fresh(t)
	_ = m.Create("sortir le chat", now.Add(time.Hour), "")
	*now = now.Add(5 * time.Hour)
	m.ring()
	if len(*rung) != 1 || !(*rung)[0].Late() {
		t.Fatalf("%+v", *rung)
	}
}

func TestRepeat(t *testing.T) {
	paris, err := time.LoadLocation("Europe/Paris")
	if err != nil {
		t.Skip(err)
	}
	m, now, rung := fresh(t)
	*now = time.Date(2027, 3, 26, 19, 0, 0, 0, paris)
	_ = m.Create("arroser", time.Date(2027, 3, 26, 20, 0, 0, 0, paris), Daily)
	*now = time.Date(2027, 3, 29, 9, 0, 0, 0, paris) // trois jours sans Hune, et l'heure d'été est passée
	m.ring()
	if len(*rung) != 1 || len(m.Rung()) != 1 {
		t.Fatalf("%+v", *rung)
	}
	if next := m.d.Reminders[0].At.In(paris); next != time.Date(2027, 3, 29, 20, 0, 0, 0, paris) {
		t.Errorf("prochain : %v", next)
	}
	*now = time.Date(2027, 3, 29, 20, 0, 0, 0, paris)
	m.ring()
	if len(*rung) != 2 || len(m.Rung()) != 1 {
		t.Errorf("un seul à la fois : %+v", m.Rung())
	}
}

func TestRefused(t *testing.T) {
	m, now, _ := fresh(t)
	for _, c := range []struct {
		text, repeat string
		at           time.Time
	}{
		{"", "", now.Add(time.Hour)}, {"a", "month", now.Add(time.Hour)}, {"a", "", now.Add(-time.Hour)},
		{"a", "", now.AddDate(3, 0, 0)}, {strings.Repeat("é", 201), "", now.Add(time.Hour)},
	} {
		if m.Create(c.text, c.at, c.repeat) == nil {
			t.Errorf("accepté : %+v", c)
		}
	}
	if err := m.Create(strings.Repeat("é", 200), now.Add(time.Hour), ""); err != nil {
		t.Error(err)
	}
}

func TestRoutes(t *testing.T) {
	m, _, _ := fresh(t)
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	do := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		return w
	}
	if w := do("GET", "/api/reminders", ""); !strings.Contains(w.Body.String(), `"reminders":[]`) {
		t.Error(w.Body)
	}
	at := m.now().Add(time.Hour).UTC().Format(time.RFC3339)
	if w := do("POST", "/api/reminders", `{"text":"test","at":"`+at+`"}`); w.Code != 200 || !strings.Contains(w.Body.String(), "test") {
		t.Error(w.Code, w.Body)
	}
	if w := do("DELETE", "/api/reminders/rien", ""); w.Code != 404 {
		t.Error(w.Code)
	}
	tried := false
	m.Try = func(game bool) { tried = game }
	if do("POST", "/api/reminders/try", `{"game":true}`); !tried {
		t.Error("essai non lancé")
	}
}
