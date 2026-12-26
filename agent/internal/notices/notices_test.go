package notices

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func serveModule(m *Module) *http.ServeMux {
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	return mux
}

type feed struct {
	Last    int64
	Notices []Notice
	Pinned  []Notice
}

func read(t *testing.T, h http.Handler, after int64) feed {
	t.Helper()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/api/notices?after="+strconv.FormatInt(after, 10), nil))
	var f feed
	if err := json.Unmarshal(w.Body.Bytes(), &f); err != nil {
		t.Fatal(err)
	}
	return f
}

func TestFeed(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "notices.json"))
	m.Pinned = func() []Notice { return []Notice{{Kind: KindReminder, Ref: "a", Title: "Rappel"}} }
	h := serveModule(m)
	m.Add(Notice{Kind: KindTask, Title: "avant"})
	first := read(t, h, 0)
	if len(first.Notices) != 0 || len(first.Pinned) != 1 {
		t.Fatalf("une page qui s'ouvre ne montre rien d'ancien, sauf les rappels : %+v", first)
	}
	m.Add(Notice{Kind: KindTask, Title: "après"})
	next := read(t, h, first.Last)
	if len(next.Notices) != 1 || next.Notices[0].Title != "après" || next.Last <= first.Last {
		t.Fatalf("%+v", next)
	}
	if again := read(t, h, next.Last); len(again.Notices) != 0 {
		t.Fatalf("montrée deux fois : %+v", again)
	}
	for range 100 {
		m.Add(Notice{})
	}
	if len(m.list) != kept {
		t.Errorf("%d gardées", len(m.list))
	}
}

func TestSettingsAreKept(t *testing.T) {
	path := filepath.Join(t.TempDir(), "notices.json")
	m := New(path)
	w := httptest.NewRecorder()
	serveModule(m).ServeHTTP(w, httptest.NewRequest("PUT", "/api/notices/settings", strings.NewReader(`{"windows":false}`)))
	if w.Code != 200 {
		t.Fatal(w.Body)
	}
	if s := New(path).s; s.Windows || !s.Game || !s.Sound {
		t.Errorf("%+v", s)
	}
}

func TestDesktop(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "notices.json"))
	var got []string
	m.card = func(title, _ string, sound bool) { got = append(got, "carte "+strconv.FormatBool(sound)) }
	m.Toast = func(title, _ string, sound bool) { got = append(got, "windows "+strconv.FormatBool(sound)) }
	playing := false
	m.full, m.Playing = func() bool { return false }, func(context.Context) bool { return playing }
	check := func(want string) {
		t.Helper()
		got = nil
		m.Desktop(context.Background(), "a", "b")
		if s := strings.Join(got, ", "); s != want {
			t.Errorf("%q au lieu de %q", s, want)
		}
	}
	check("windows true")
	if !Supported {
		return
	}
	playing = true
	check("carte true, windows false") // un seul son
	off := false
	_ = m.change(nil, &off, nil)
	check("windows true")
	on := true
	_ = m.change(&off, &on, &off)
	check("carte false")
}
