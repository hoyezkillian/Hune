package twitch

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestTopCategories(t *testing.T) {
	calls := 0
	fake := http.NewServeMux()
	fake.HandleFunc("/token", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, `{"access_token":"app","expires_in":3600}`)
	})
	fake.HandleFunc("GET /helix/games/top", func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Query().Get("after") == "" {
			_, _ = io.WriteString(w, `{"data":[{"id":"1","name":"Fortnite","box_art_url":"x-{width}x{height}.jpg"}],"pagination":{"cursor":"p2"}}`)
			return
		}
		_, _ = io.WriteString(w, `{"data":[{"id":"2","name":"War Thunder"}],"pagination":{}}`)
	})
	srv := httptest.NewServer(fake)
	defer srv.Close()

	m, err := New(filepath.Join(t.TempDir(), "twitch.json"), filepath.Join(t.TempDir(), "twitch.db"))
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	read := func() []Category {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/twitch/categories/top", nil))
		var out []Category
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("%d %s", rec.Code, rec.Body)
		}
		return out
	}
	if got := read(); len(got) != 0 {
		t.Fatalf("sans Twitch : %v", got)
	}

	m.s.ClientID, m.s.ClientSecret = "cid", "secret"
	m.resetClient()
	m.client.AuthURL, m.client.APIURL = srv.URL+"/token", srv.URL+"/helix"
	for range 2 { // la deuxième lecture vient de la mémoire
		got := read()
		if len(got) != 2 || got[1].Name != "War Thunder" || got[0].BoxArt != "x-104x144.jpg" {
			t.Fatalf("catégories : %+v", got)
		}
	}
	if calls != 2 {
		t.Fatalf("%d demandes à Twitch, 2 attendues", calls)
	}
}
