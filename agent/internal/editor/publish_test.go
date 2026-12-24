package editor

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// Faux Google / TikTok : jeton, compte, envoi.
func fakePlatform(t *testing.T) (*httptest.Server, *[]string) {
	var mu sync.Mutex
	var log []string
	note := func(s string) { mu.Lock(); log = append(log, s); mu.Unlock() }
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			r.ParseForm()
			note("token " + r.Form.Get("grant_type") + " " + r.Form.Get("code_verifier"))
			json.NewEncoder(w).Encode(map[string]any{"access_token": "AT", "refresh_token": "RT", "expires_in": 3600})
		case r.URL.Path == "/account":
			json.NewEncoder(w).Encode(map[string]any{"items": []any{map[string]any{"snippet": map[string]any{"title": "Keywoz"}}}})
		case r.URL.Path == "/yt-init":
			body, _ := io.ReadAll(r.Body)
			note("yt-init " + r.Header.Get("X-Upload-Content-Length") + " " + string(body))
			w.Header().Set("Location", srv.URL+"/yt-put")
		case r.URL.Path == "/yt-put":
			b, _ := io.ReadAll(r.Body)
			note("yt-put " + string(b))
			json.NewEncoder(w).Encode(map[string]any{"id": "abc123"})
		case r.URL.Path == "/tt-init":
			body, _ := io.ReadAll(r.Body)
			note("tt-init " + string(body))
			json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"upload_url": srv.URL + "/tt-put", "publish_id": "p1"}})
		case r.URL.Path == "/tt-put":
			io.Copy(io.Discard, r.Body)
			note("tt-put " + r.Header.Get("Content-Range"))
			w.WriteHeader(http.StatusCreated)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv, &log
}

func TestPublishYouTubeAndTikTok(t *testing.T) {
	srv, log := fakePlatform(t)
	m, dir := newTestModule(t)
	m.pub.urls = map[string]Endpoints{
		"youtube": {Auth: srv.URL + "/auth", Token: srv.URL + "/token", Account: srv.URL + "/account", Upload: srv.URL + "/yt-init"},
		"tiktok":  {Auth: srv.URL + "/auth", Token: srv.URL + "/token", Account: srv.URL + "/account", Upload: srv.URL + "/tt-init"},
	}
	os.WriteFile(filepath.Join(dir, "out", "clip.mp4"), []byte("VIDEO"), 0o600)

	if _, err := m.pub.loginURL("youtube", "http://127.0.0.1:8484/api/editor/youtube/callback"); err == nil {
		t.Fatal("connexion sans appli acceptée")
	}
	m.pub.p["youtube"].ClientID, m.pub.p["youtube"].ClientSecret = "id", "secret"
	m.pub.p["tiktok"].ClientID, m.pub.p["tiktok"].ClientSecret = "key", "secret"

	for _, platform := range []string{"youtube", "tiktok"} {
		u, err := m.pub.loginURL(platform, "http://x/cb")
		if err != nil {
			t.Fatal(err)
		}
		q, _ := url.Parse(u)
		state := q.Query().Get("state")
		if q.Query().Get("code_challenge") == "" || q.Query().Get("scope") != platformScopes[platform] {
			t.Fatalf("%s : adresse incomplète %s", platform, u)
		}
		if err := m.pub.finish(t.Context(), platform, "faux", "code"); err == nil {
			t.Fatal("state inconnu accepté")
		}
		if err := m.pub.finish(t.Context(), platform, state, "code"); err != nil {
			t.Fatal(err)
		}
		if err := m.pub.finish(t.Context(), platform, state, "code"); err == nil {
			t.Fatal("state réutilisé accepté")
		}
		// La preuve PKCE envoyée correspond bien à l'empreinte annoncée (hexadécimal pour TikTok).
		ver := strings.Fields((*log)[len(*log)-1])[2]
		if platform == "tiktok" {
			sum := sha256.Sum256([]byte(ver))
			if q.Query().Get("code_challenge") != hex.EncodeToString(sum[:]) {
				t.Fatal("PKCE TikTok")
			}
		}
	}
	if st := m.pub.p["youtube"]; st.Account != "Keywoz" || st.RefreshToken != "RT" {
		t.Fatalf("compte : %+v", st)
	}
	// Le fichier publish.json n'est lisible que par l'utilisateur, et la page ne voit aucun jeton.
	b, _ := json.Marshal(m.pub.status(httptest.NewRequest("GET", "http://127.0.0.1:8484/", nil)))
	if strings.Contains(string(b), "secret") || strings.Contains(string(b), "RT") {
		t.Fatalf("secret visible : %s", b)
	}

	wait := func(j *Job) {
		for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
			m.mu.Lock()
			state, msg := j.State, j.Error
			m.mu.Unlock()
			if state == "error" {
				t.Fatal(msg)
			}
			if state == "done" {
				return
			}
		}
		t.Fatal("trop long")
	}
	if _, err := m.upload("youtube", UploadInput{ID: "out/clip.mp4", Title: "", Privacy: "private"}); err == nil {
		t.Fatal("titre vide accepté")
	}
	results := make(chan UploadResult, 4)
	m.OnUpload = func(r UploadResult) { results <- r }
	j, err := m.upload("youtube", UploadInput{ID: "out/clip.mp4", Title: "Malenia", Privacy: "private"})
	if err != nil {
		t.Fatal(err)
	}
	wait(j)
	if j.Link != "https://youtu.be/abc123" {
		t.Fatalf("lien : %q", j.Link)
	}
	if r := <-results; r != (UploadResult{Platform: "YouTube", Name: "clip", Link: j.Link, OK: true}) {
		t.Fatalf("fin d'envoi : %+v", r)
	}
	j, err = m.upload("tiktok", UploadInput{ID: "out/clip.mp4"})
	if err != nil {
		t.Fatal(err)
	}
	wait(j)
	all := strings.Join(*log, "\n")
	for _, want := range []string{`yt-init 5 {"snippet"`, "yt-put VIDEO", `"total_chunk_count":1`, "tt-put bytes 0-4/5"} {
		if !strings.Contains(all, want) {
			t.Errorf("il manque %q dans\n%s", want, all)
		}
	}
}

func TestTikTokChunks(t *testing.T) {
	if c, n := tiktokChunks(10 << 20); c != 10<<20 || n != 1 {
		t.Error("petit fichier : un seul morceau")
	}
	c, n := tiktokChunks(100<<20 + 5)
	if c != 32<<20 || n != 3 || 100<<20+5-(n-1)*c > 64<<20 {
		t.Errorf("gros fichier : %d × %d", n, c)
	}
}
