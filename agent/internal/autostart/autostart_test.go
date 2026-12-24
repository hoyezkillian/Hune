package autostart

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type fakeEntry struct{ on bool }

func (f *fakeEntry) enabled() (bool, error) { return f.on, nil }
func (f *fakeEntry) enable() error          { f.on = true; return nil }
func (f *fakeEntry) disable() error         { f.on = false; return nil }
func (f *fakeEntry) repair() error          { return nil }

func call(m *Module, method, body string) (int, string) {
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(method, "/api/autostart", strings.NewReader(body)))
	return rec.Code, strings.TrimSpace(rec.Body.String())
}

func TestRoutes(t *testing.T) {
	m := &Module{e: &fakeEntry{}}
	for _, c := range []struct {
		method, body string
		code         int
		want         string
	}{
		{"GET", "", 200, `{"supported":true,"enabled":false}`},
		{"PUT", `{"enabled":true}`, 200, `{"supported":true,"enabled":true}`},
		{"PUT", `{}`, 400, ""}, // sans valeur, on ne touche à rien
		{"GET", "", 200, `{"supported":true,"enabled":true}`},
		{"PUT", `{"enabled":false}`, 200, `{"supported":true,"enabled":false}`},
	} {
		code, body := call(m, c.method, c.body)
		if code != c.code || (c.want != "" && body != c.want) {
			t.Errorf("%s %s : %d %s", c.method, c.body, code, body)
		}
	}
}

func TestUnsupported(t *testing.T) {
	m := New("dev") // go run : jamais inscrit dans Windows
	if code, body := call(m, "GET", ""); code != 200 || body != `{"supported":false,"enabled":false}` {
		t.Errorf("GET : %d %s", code, body)
	}
	if code, _ := call(m, "PUT", `{"enabled":true}`); code != http.StatusNotImplemented {
		t.Errorf("PUT : %d", code)
	}
}
