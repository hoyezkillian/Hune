package gaming

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

// La page Gaming s'ouvre sans attendre Ollama : éteint, il fait patienter 2 s sous Windows.
func TestOverviewNeverWaitsForOllama(t *testing.T) {
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-release
		_, _ = w.Write([]byte(`{"models":[{"name":"qwen2.5:7b"}]}`))
	}))
	defer srv.Close()
	t.Setenv("HUNE_OLLAMA_URL", srv.URL)
	dir := t.TempDir()
	m, err := New(filepath.Join(dir, "gaming.json"), filepath.Join(dir, "gaming.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.store.Close()
	start := time.Now()
	ov := m.Overview(t.Context())
	if d := time.Since(start); d > 500*time.Millisecond {
		t.Fatalf("la page a attendu %v", d)
	}
	if ov.Settings.AIReady {
		t.Fatal("IA annoncée avant sa réponse")
	}
	close(release)
	for end := time.Now().Add(5 * time.Second); ; time.Sleep(10 * time.Millisecond) {
		if s := m.Overview(t.Context()).Settings; s.AIReady && s.AIModelUsed == "qwen2.5:7b" {
			return
		}
		if time.Now().After(end) {
			t.Fatal("la réponse d'Ollama n'est jamais arrivée dans la page")
		}
	}
}

// Au lancement, les jeux déjà connus s'affichent avant les demandes à Steam.
func TestShowEarly(t *testing.T) {
	dir := t.TempDir()
	m, err := New(filepath.Join(dir, "gaming.json"), filepath.Join(dir, "gaming.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.store.Close()
	m.store.SetName(t.Context(), 20, "Connu")
	games := map[int]*Game{10: {AppID: 10, Name: "Installé"}, 20: {AppID: 20}, 30: {AppID: 30}}
	m.showEarly(t.Context(), SteamInfo{Found: true}, games)
	if len(m.library) != 2 || m.updated != nil || games[20].Name != "" {
		t.Fatalf("%+v %v", m.library, m.updated)
	}
	now := time.Now()
	m.updated, m.library = &now, nil
	m.showEarly(t.Context(), SteamInfo{}, games)
	if m.library != nil {
		t.Fatal("une vraie liste ne doit pas être remplacée")
	}
}
