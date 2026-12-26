package twitch

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

func TestParseDuration(t *testing.T) {
	for in, want := range map[string]int{"3h21m5s": 12065, "45m": 2700, "12s": 12, "": 0} {
		if got := ParseDuration(in); got != want {
			t.Errorf("%q = %d, want %d", in, got, want)
		}
	}
}

// fakeTwitch imite l'API Helix : un jeton, une chaîne en live, une rediffusion, pas de planning.
func fakeTwitch(t *testing.T) *httptest.Server {
	mux := http.NewServeMux()
	tokens := 0
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		if r.Form.Get("client_secret") != "s3cret" {
			w.WriteHeader(400)
			return
		}
		tokens++
		w.Write([]byte(`{"access_token":"tok","expires_in":3600}`))
	})
	check := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer tok" || r.Header.Get("Client-Id") != "cid" {
				w.WriteHeader(401)
				return
			}
			h(w, r)
		}
	}
	mux.HandleFunc("/helix/users", check(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"data":[{"id":"42","login":"keywoz","display_name":"Keywoz","created_at":"2020-01-01T00:00:00Z"}]}`))
	}))
	mux.HandleFunc("/helix/streams", check(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"data":[{"id":"s1","title":"Malenia no hit","game_name":"ELDEN RING","viewer_count":37,"started_at":"2026-12-08T18:00:00Z","thumbnail_url":"https://x/{width}x{height}.jpg"}]}`))
	}))
	mux.HandleFunc("/helix/channels", check(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"data":[{"title":"Malenia no hit","game_name":"ELDEN RING","tags":["Français"]}]}`))
	}))
	mux.HandleFunc("/helix/videos", check(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"data":[{"id":"v1","title":"Live d'hier","duration":"2h30m0s","view_count":120,"created_at":"` + time.Now().Add(-24*time.Hour).UTC().Format(time.RFC3339) + `","thumbnail_url":"https://x/%{width}x%{height}.jpg"}]}`))
	}))
	mux.HandleFunc("/helix/clips", check(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte(`{"data":[]}`)) }))
	mux.HandleFunc("/helix/schedule", check(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(404) }))
	return httptest.NewServer(mux)
}

func TestFetchAndStats(t *testing.T) {
	srv := fakeTwitch(t)
	defer srv.Close()
	c := NewClient("cid", "s3cret")
	c.AuthURL, c.APIURL = srv.URL+"/token", srv.URL+"/helix"

	ov, uid, err := fetch(context.Background(), c, "keywoz", "")
	if err != nil || uid != "42" {
		t.Fatalf("fetch : %v (uid %s)", err, uid)
	}
	if ov.Live == nil || ov.Live.ViewerCount != 37 || ov.Live.ThumbnailURL != "https://x/320x180.jpg" {
		t.Fatalf("live : %+v", ov.Live)
	}
	if len(ov.Vods) != 1 || ov.Vods[0].DurationSeconds != 9000 || len(ov.Schedule) != 0 {
		t.Fatalf("vods/planning : %+v %+v", ov.Vods, ov.Schedule)
	}

	st, err := OpenStore(filepath.Join(t.TempDir(), "twitch.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	ctx := context.Background()
	live := helixStream{ID: "s1", StartedAt: time.Now().Add(-time.Hour), ViewerCount: 30}
	st.RecordSample(ctx, live, time.Now())
	live.ViewerCount = 50
	st.RecordSample(ctx, live, time.Now())
	sessions, _ := st.Sessions(ctx, 10)
	if len(sessions) != 1 || sessions[0].PeakViewers != 50 || sessions[0].AvgViewers != 40 {
		t.Fatalf("sessions : %+v", sessions)
	}
	stats := ComputeStats(ov.Vods, sessions, time.Now())
	if stats.Streams30d != 1 || stats.Hours30d != 2.5 || stats.AvgViewers30d != 40 || stats.PeakViewers30d != 50 {
		t.Fatalf("stats : %+v", stats)
	}

	bad := NewClient("cid", "nope")
	bad.AuthURL, bad.APIURL = srv.URL+"/token", srv.URL+"/helix"
	if _, _, err := fetch(ctx, bad, "keywoz", ""); err != ErrBadCredentials {
		t.Fatalf("mauvais secret : %v", err)
	}
}

func TestIdeasAndPlans(t *testing.T) {
	st, _ := OpenStore(filepath.Join(t.TempDir(), "twitch.db"))
	defer st.Close()
	ctx := context.Background()
	i, _ := st.AddIdea(ctx, Idea{Title: "Run all bosses", Status: "idea"})
	st.AddIdea(ctx, Idea{Title: "Autre", Status: "idea"})
	if ok, _ := st.SetIdeaStatus(ctx, i.ID, "planned"); !ok {
		t.Fatal("statut non changé")
	}
	ideas, _ := st.Ideas(ctx)
	if len(ideas) != 2 || ideas[0].ID != i.ID {
		t.Fatalf("les idées planifiées d'abord : %+v", ideas)
	}
	p, _ := st.AddPlan(ctx, Plan{Title: "Live", Start: time.Now().Add(time.Hour), DurationMinutes: 120})
	if ok, _ := st.Delete(ctx, "plans", p.ID); !ok {
		t.Fatal("plan non supprimé")
	}
}

func TestChannelNameAcceptsAddresses(t *testing.T) {
	for in, want := range map[string]string{
		"Keywoz": "keywoz", " @keywoz ": "keywoz", "twitch.tv/keywoz": "keywoz", "https://www.twitch.tv/Keywoz?sr=a": "keywoz",
		"http://m.twitch.tv/keywoz/videos": "keywoz", "": "", "deux mots": "deux mots", "a/b": "a/b",
	} {
		if got := channelName(in); got != want {
			t.Errorf("%q : %q, attendu %q", in, got, want)
		}
	}
}
