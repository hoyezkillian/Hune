package gaming

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestOnlineAI(t *testing.T) {
	status := 200
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Model  string `json:"model"`
			Effort string `json:"reasoning_effort"`
		}
		json.NewDecoder(r.Body).Decode(&body)
		if body.Model != "m" || body.Effort != "low" || r.Header.Get("Authorization") != "Bearer cle" {
			t.Errorf("demande inattendue : %+v", body)
		}
		w.WriteHeader(status)
		w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}]}`))
	}))
	defer srv.Close()
	old := onlineAIs["groq"]
	defer func() { onlineAIs["groq"] = old }()
	onlineAIs["groq"] = onlineAI{Name: "Groq", BaseURL: srv.URL, Model: "m", Effort: "low"}

	// L'adresse réglée avant (« Autre IA ») ne doit pas détourner la clé
	ai := AISettings{Kind: "groq", APIKey: "cle", BaseURL: "http://127.0.0.1:1"}
	if !ai.Ready() || ai.OnThisPC() || (AISettings{Kind: "groq"}).Ready() {
		t.Fatal("prête avec une clé seulement, et jamais « sur ce PC »")
	}
	if out, err := ai.Generate(t.Context(), "s", "q"); err != nil || out != "ok" {
		t.Fatalf("%q %v", out, err)
	}
	for code, want := range map[int]string{401: "refusée", 413: "trop longue", 429: "limite gratuite"} {
		status = code
		if _, err := ai.Generate(t.Context(), "s", "q"); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%d : %v", code, err)
		}
	}
}

func TestKeepsKey(t *testing.T) {
	a := AISettings{Kind: "openai", BaseURL: "https://api.openai.com/v1"}
	if !a.keepsKey("openai", "https://api.openai.com/v1/") {
		t.Error("même adresse : la clé reste")
	}
	if a.keepsKey("openai", "https://autre.example/v1") || a.keepsKey("mistral", "") {
		t.Error("autre service : la clé ne doit pas suivre")
	}
	if !(AISettings{Kind: "groq"}).keepsKey("groq", "peu importe") {
		t.Error("Groq : l'adresse est fixe")
	}
}

func TestParseClaudeCode(t *testing.T) {
	if out, err := parseClaudeCode([]byte(`{"is_error":false,"result":"## Tuto"}`)); err != nil || out != "## Tuto" {
		t.Fatalf("%q %v", out, err)
	}
	for in, want := range map[string]string{
		`{"is_error":true,"subtype":"success","result":"Not logged in · Please run /login"}`: "pas connecté",
		`{"is_error":true,"result":"You've hit your session limit"}`:                         "limite",
		`{"is_error":true,"result":"boom"}`:                                                  "erreur",
		`error: unknown option`:                                                              "claude update",
	} {
		if out, err := parseClaudeCode([]byte(in)); err == nil || out != "" || !strings.Contains(err.Error(), want) {
			t.Errorf("%s : %q %v", in, out, err)
		}
	}
}

func TestClaudeCodeIsOffByDefault(t *testing.T) {
	t.Setenv("HUNE_CLAUDE_CODE", "")
	m, _ := New(filepath.Join(t.TempDir(), "gaming.json"), filepath.Join(t.TempDir(), "gaming.db"))
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/gaming/settings", strings.NewReader(`{"ai":{"kind":"claude-code"}}`)))
	if rec.Code != http.StatusForbidden {
		t.Fatalf("accepté sans HUNE_CLAUDE_CODE : %d", rec.Code)
	}
	ai := AISettings{Kind: claudeCodeKind}
	if _, err := ai.Generate(t.Context(), "s", "q"); err == nil || ai.Ready() || m.claudeCode.Status(t.Context()).Allowed {
		t.Fatal("Claude Code doit rester coupé")
	}
}

func TestClaudeCodeRunsWithoutTools(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("faux programme écrit en shell")
	}
	dir := t.TempDir()
	script := `#!/bin/sh
if [ "$1" = auth ]; then echo '{"loggedIn":true,"authMethod":"claude.ai"}'; exit 0; fi
echo "$@" > "` + dir + `/args"; cat > "` + dir + `/prompt"
echo '{"is_error":false,"result":"réponse"}'
`
	if err := os.WriteFile(filepath.Join(dir, "claude"), []byte(script), 0o700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PATH", dir+string(os.PathListSeparator)+os.Getenv("PATH"))
	t.Setenv("HUNE_CLAUDE_CODE", "1")
	var c claudeCode
	if st := c.Status(t.Context()); !st.Installed || !st.LoggedIn || st.Auth != "claude.ai" {
		t.Fatalf("%+v", st)
	}
	ai := AISettings{Kind: claudeCodeKind}
	out, err := ai.Generate(t.Context(), "consigne", "ma question")
	if err != nil || out != "réponse" || !ai.Ready() || ai.OnThisPC() {
		t.Fatalf("%q %v", out, err)
	}
	args, _ := os.ReadFile(filepath.Join(dir, "args"))
	prompt, _ := os.ReadFile(filepath.Join(dir, "prompt"))
	if !strings.Contains(string(args), "--tools= ") || strings.Contains(string(args), "question") || string(prompt) != "ma question" {
		t.Fatalf("args %s, prompt %s", args, prompt)
	}
}
