package gaming

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"
)

func TestPickModel(t *testing.T) {
	cases := []struct {
		in   []string
		want string
	}{
		{[]string{"nomic-embed-text:latest", "llama3.2:3b", "qwen2.5:7b"}, "qwen2.5:7b"},
		{[]string{"llama3.1:latest", "phi3:mini"}, "llama3.1:latest"},
		{[]string{"nomic-embed-text:latest"}, ""},
		{[]string{"monmodele:latest"}, "monmodele:latest"},
		{nil, ""},
	}
	for _, c := range cases {
		if got := PickModel(c.in); got != c.want {
			t.Errorf("PickModel(%v) = %q, attendu %q", c.in, got, c.want)
		}
	}
}

func TestAutomaticAIUsesOllamaWhenItRuns(t *testing.T) {
	models := `{"models":[]}`
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/tags", func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, models) })
	mux.HandleFunc("POST /api/pull", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `{"status":"pulling","total":200,"completed":50}`+"\n"+`{"status":"success"}`+"\n")
		models = `{"models":[{"name":"qwen2.5:7b"}]}`
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	t.Setenv("HUNE_OLLAMA_URL", srv.URL)

	m, err := New(filepath.Join(t.TempDir(), "gaming.json"), filepath.Join(t.TempDir(), "gaming.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.store.Close() }) // Windows n'efface pas un fichier ouvert
	if _, _, ok := m.AI(); ok {
		t.Fatal("Ollama sans modèle : pas d'IA prête")
	}
	if st := m.ollama.Status(t.Context()); !st.Running || st.Model != "" {
		t.Fatalf("%+v", st)
	}
	if err := m.ollama.Pull(RecommendedModel); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 50 && m.ollama.Status(t.Context()).Pulling != ""; i++ {
		time.Sleep(10 * time.Millisecond)
	}
	a, model, ok := m.AI()
	if !ok || model != "qwen2.5:7b" || a.BaseURL != srv.URL+"/v1" {
		t.Fatalf("après téléchargement : %+v %s %v", a, model, ok)
	}
	// « off » coupe l'IA même si Ollama tourne
	m.s.AI.Kind = "off"
	if _, _, ok := m.AI(); ok {
		t.Fatal("IA coupée mais encore utilisée")
	}
}

func TestAutomaticAIWithoutOllama(t *testing.T) {
	t.Setenv("HUNE_OLLAMA_URL", "http://127.0.0.1:1") // personne n'écoute
	m, _ := New(filepath.Join(t.TempDir(), "gaming.json"), filepath.Join(t.TempDir(), "gaming.db"))
	t.Cleanup(func() { _ = m.store.Close() }) // Windows n'efface pas un fichier ouvert
	if st := m.ollama.Status(t.Context()); st.Running {
		t.Fatal("Ollama vu alors qu'il ne tourne pas")
	}
	if _, _, ok := m.AI(); ok {
		t.Fatal("pas d'IA attendue")
	}
}

func TestOnThisPC(t *testing.T) {
	for base, want := range map[string]bool{
		"http://localhost:11434/v1": true, "http://127.0.0.1:1234/v1": true, "http://[::1]:1234": true,
		"https://api.openai.com/v1": false, "http://localhost.evil.com": false, "": false,
	} {
		if got := (AISettings{Kind: "openai", BaseURL: base}).OnThisPC(); got != want {
			t.Errorf("%q: got %v", base, got)
		}
	}
	if (AISettings{Kind: "anthropic", BaseURL: "http://localhost"}).OnThisPC() {
		t.Error("Claude is never local")
	}
}

// Une page fermée pendant la vérification ne fait pas passer Ollama pour éteint.
func TestOllamaStatusSurvivesClosedPage(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"models":[{"name":"qwen2.5:7b"}]}`))
	}))
	defer srv.Close()
	t.Setenv("HUNE_OLLAMA_URL", srv.URL)
	o := newOllama()
	closed, cancel := context.WithCancel(t.Context())
	cancel()
	o.Status(closed)
	if st := o.Status(t.Context()); !st.Running || st.Model != "qwen2.5:7b" {
		t.Fatalf("Ollama tourne, mais Hune le croit éteint : %+v", st)
	}
}
