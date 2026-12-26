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
	for code, want := range map[int]string{401: "IA gratuite", 402: "solde", 403: "autorise-le", 413: "trop longue", 429: "d'un coup", 503: "en panne"} {
		status = code
		if _, err := ai.Generate(t.Context(), "s", "q"); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%d : %v", code, err)
		}
	}
}

func TestOnlineAIExplains(t *testing.T) {
	for _, c := range []struct {
		ai, body, perMinute string
		code                int
		want                string
	}{
		// Une clé Mistral valable, sans crédits
		{"mistral", `{"message":"You need a subscription to access this API."}`, "", 402, "pas de crédits"},
		{"mistral", `{"message":"Rate limit exceeded"}`, "0", 429, "pas de crédits"},
		{"mistral", `{"detail":"Invalid API Key"}`, "", 401, "IA gratuite"},
		{"openrouter", `{"error":{"code":401}}`, "", 401, "sk-or-"},
		{"groq", `error code: 1010`, "", 403, "VPN"},
		{"groq", `{"error":{"type":"permissions_error"}}`, "", 403, "autorise-le"},
		{"groq", `{"error":{"message":"Rate limit reached on requests per day (RPD)"}}`, "", 429, "demain"},
		{"openrouter", `{"error":{"message":"Rate limit exceeded: free-models-per-day"}}`, "", 429, "demain"},
		{"openrouter", `{"error":{"message":"No endpoints found matching your data policy"}}`, "", 404, "settings/privacy"},
		{"openrouter", `{}`, "", 418, "418"},
	} {
		rec := httptest.NewRecorder()
		if c.perMinute != "" {
			rec.Header().Set("X-Ratelimit-Limit-Req-Minute", c.perMinute)
		}
		rec.WriteHeader(c.code)
		rec.WriteString(c.body)
		if err := onlineAIs[c.ai].explain(rec.Result(), "m"); !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s %d : %v", c.ai, c.code, err)
		}
	}
}

func TestOpenRouterTriesOtherModelsAndWaits(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		models, _ := body["models"].([]any)
		if calls++; calls == 3 { // la liste a été refusée : le service choisit
			if body["model"] != "openrouter/free" || models != nil {
				t.Errorf("demande inattendue : %v", body)
			}
			w.Write([]byte(`{"choices":[{"message":{"content":"ok"}}]}`))
			return
		}
		if len(models) != 3 || body["model"] != nil || r.UserAgent() != "Hune" || r.Header.Get("Authorization") != "Bearer sk-or-x" {
			t.Errorf("demande inattendue : %v, %v", body, r.Header)
		}
		if calls == 1 {
			w.Header().Set("Retry-After", "0.01")
			w.WriteHeader(429)
			return
		}
		w.WriteHeader(400)
	}))
	defer srv.Close()
	old := onlineAIs["openrouter"]
	defer func() { onlineAIs["openrouter"] = old }()
	local := old
	local.BaseURL = srv.URL
	onlineAIs["openrouter"] = local

	m, _ := New(filepath.Join(t.TempDir(), "gaming.json"), filepath.Join(t.TempDir(), "gaming.db"))
	t.Cleanup(func() { _ = m.store.Close() }) // Windows n'efface pas un fichier ouvert
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	do := func(method, path, body string) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
		return rec
	}
	if rec := do("PUT", "/api/gaming/settings", `{"ai":{"kind":"openrouter"}}`); rec.Code != 200 {
		t.Fatal(rec.Body)
	}
	if rec := do("POST", "/api/gaming/ai/test", ""); rec.Code != http.StatusConflict {
		t.Fatalf("sans clé : %d", rec.Code)
	}
	do("PUT", "/api/gaming/settings", `{"ai":{"kind":"openrouter","apiKey":" sk-or-x\n"}}`)
	if rec := do("POST", "/api/gaming/ai/test", ""); rec.Code != http.StatusNoContent || calls != 3 {
		t.Fatalf("%d après %d appels : %s", rec.Code, calls, rec.Body)
	}
}

func TestCleanKey(t *testing.T) {
	for _, in := range []string{" gsk_abc\r\n", "Bearer gsk_abc", `"gsk_abc"`, "gsk_\n abc\u200b"} {
		if got := cleanKey(in); got != "gsk_abc" {
			t.Errorf("%q : %q", in, got)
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
	t.Cleanup(func() { _ = m.store.Close() }) // Windows n'efface pas un fichier ouvert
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
