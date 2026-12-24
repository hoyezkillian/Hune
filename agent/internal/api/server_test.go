package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/elevate"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// fakeSource renvoie des valeurs fixes : le test ne dépend pas de la machine qui le lance.
type fakeSource struct{}

func (fakeSource) Machine() system.Machine {
	return system.Machine{ID: "test-pc", Name: "test-pc", Online: true}
}
func (fakeSource) Metrics() system.Metrics {
	return system.Metrics{MachineID: "test-pc", CPUPercent: 42}
}

func (fakeSource) Hardware() system.Hardware {
	return system.Hardware{MachineID: "test-pc", CPU: system.CPUInfo{Model: "Test CPU", Threads: 8}}
}

func newTestHandler() http.Handler {
	return NewHandler(fakeSource{}, Config{Token: "secret", AllowedOrigins: []string{"http://localhost:5173"}})
}

func do(h http.Handler, method, path string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, nil)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestHealthIsPublic(t *testing.T) {
	if rec := do(newTestHandler(), "GET", "/api/health", nil); rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
}

func TestMetricsRequiresToken(t *testing.T) {
	h := newTestHandler()
	for name, headers := range map[string]map[string]string{
		"sans jeton":     nil,
		"mauvais jeton":  {"Authorization": "Bearer nope"},
		"mauvais format": {"Authorization": "secret"},
	} {
		if rec := do(h, "GET", "/api/metrics", headers); rec.Code != http.StatusUnauthorized {
			t.Errorf("%s : status = %d, want 401", name, rec.Code)
		}
	}
}

func TestMetricsWithToken(t *testing.T) {
	rec := do(newTestHandler(), "GET", "/api/metrics", map[string]string{"Authorization": "Bearer secret"})
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	var body map[string]system.Metrics
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body["test-pc"].CPUPercent != 42 {
		t.Fatalf("body = %+v", body)
	}
}

func TestHardwareWithToken(t *testing.T) {
	h := newTestHandler()
	if rec := do(h, "GET", "/api/hardware", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans jeton : status = %d, want 401", rec.Code)
	}
	rec := do(h, "GET", "/api/hardware", map[string]string{"Authorization": "Bearer secret"})
	var body map[string]system.Hardware
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if body["test-pc"].CPU.Model != "Test CPU" {
		t.Fatalf("body = %+v", body)
	}
}

type fakeSecurity struct{}

func (fakeSecurity) Report() security.Report {
	return security.Report{MachineID: "test-pc", Listening: []security.Listener{{Port: 445, Exposed: true}}}
}

func TestSecurityWithToken(t *testing.T) {
	h := NewHandler(fakeSource{}, Config{Token: "secret", Security: fakeSecurity{}})
	if rec := do(h, "GET", "/api/security", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans jeton : status = %d, want 401", rec.Code)
	}
	rec := do(h, "GET", "/api/security", map[string]string{"Authorization": "Bearer secret"})
	var body map[string]security.Report
	if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	if len(body["test-pc"].Listening) != 1 || body["test-pc"].Listening[0].Port != 445 {
		t.Fatalf("body = %+v", body)
	}
}

func TestEmptyServerTokenRejectsEverything(t *testing.T) {
	h := NewHandler(fakeSource{}, Config{Token: ""})
	if rec := do(h, "GET", "/api/metrics", map[string]string{"Authorization": "Bearer "}); rec.Code != http.StatusUnauthorized {
		t.Fatalf("un jeton vide ne doit jamais ouvrir l'accès, status = %d", rec.Code)
	}
}

func TestCORSOnlyForAllowedOrigin(t *testing.T) {
	h := newTestHandler()
	ok := do(h, "OPTIONS", "/api/metrics", map[string]string{"Origin": "http://localhost:5173"})
	if ok.Header().Get("Access-Control-Allow-Origin") != "http://localhost:5173" {
		t.Error("l'origine autorisée doit recevoir l'en-tête CORS")
	}
	bad := do(h, "OPTIONS", "/api/metrics", map[string]string{"Origin": "https://evil.example"})
	if bad.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("une origine inconnue ne doit pas recevoir l'en-tête CORS")
	}
}

func TestHostCheckBlocksRebinding(t *testing.T) {
	h := NewHandler(fakeSource{}, Config{Token: "secret", AllowedHosts: []string{"localhost", "127.0.0.1"}})
	ok := httptest.NewRequest("GET", "/api/health", nil)
	ok.Host = "127.0.0.1:8484"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, ok)
	if rec.Code != http.StatusOK {
		t.Fatalf("127.0.0.1 doit être accepté, status = %d", rec.Code)
	}
	evil := httptest.NewRequest("GET", "/api/health", nil)
	evil.Host = "evil.example:8484"
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, evil)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("un Host inconnu doit être refusé, status = %d", rec.Code)
	}
}

func TestUIServedOnRoot(t *testing.T) {
	ui := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte("ui")) })
	h := NewHandler(fakeSource{}, Config{Token: "secret", UI: ui})
	if rec := do(h, "GET", "/", nil); rec.Body.String() != "ui" {
		t.Fatalf("la racine doit servir l'interface, body = %q", rec.Body.String())
	}
	if rec := do(h, "GET", "/api/metrics", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("l'API reste protégée, status = %d", rec.Code)
	}
}

func TestLaunchRequiresTokenAndValidMode(t *testing.T) {
	var got string
	h := NewHandler(fakeSource{}, Config{Token: "secret", Launch: func(mode string) error { got = mode; return nil }})
	if rec := do(h, "POST", "/api/launch?mode=app", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans jeton : status = %d, want 401", rec.Code)
	}
	auth := map[string]string{"Authorization": "Bearer secret"}
	if rec := do(h, "POST", "/api/launch?mode=evil", auth); rec.Code != http.StatusBadRequest {
		t.Fatalf("mode invalide : status = %d, want 400", rec.Code)
	}
	if rec := do(h, "POST", "/api/launch?mode=web", auth); rec.Code != http.StatusNoContent || got != "web" {
		t.Fatalf("mode web : status = %d, mode reçu = %q", rec.Code, got)
	}
}

func TestElevate(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want int
	}{
		{"accepted", nil, http.StatusAccepted},
		{"cancelled", elevate.ErrCancelled, http.StatusConflict},
		{"unsupported", elevate.ErrUnsupported, http.StatusNotImplemented},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			h := NewHandler(fakeSource{}, Config{Token: "secret", Elevate: func() error { return c.err }})
			if rec := do(h, "POST", "/api/elevate", nil); rec.Code != http.StatusUnauthorized {
				t.Fatalf("without token: status = %d, want 401", rec.Code)
			}
			rec := do(h, "POST", "/api/elevate", map[string]string{"Authorization": "Bearer secret"})
			if rec.Code != c.want {
				t.Fatalf("status = %d, want %d", rec.Code, c.want)
			}
		})
	}
}

type fakeAlerts struct{ hook string }

func (f *fakeAlerts) Public() alerts.Public {
	return alerts.Public{DiscordConfigured: f.hook != "", MinSeverity: "critical"}
}
func (f *fakeAlerts) Update(c alerts.Change) error {
	w := c.DiscordWebhook
	if w != nil {
		if *w != "" && !alerts.ValidWebhook(*w) {
			return alerts.ErrInvalidWebhook
		}
		f.hook = *w
	}
	return nil
}
func (f *fakeAlerts) Test(context.Context) error      { return nil }
func (f *fakeAlerts) TestPhone(context.Context) error { return nil }
func (f *fakeAlerts) Phone() (alerts.PhoneLink, error) {
	return alerts.PhoneLink{Topic: "hune-secret"}, nil
}

func TestAlertSettings(t *testing.T) {
	h := NewHandler(fakeSource{}, Config{Token: "secret", Alerts: &fakeAlerts{}})
	auth := map[string]string{"Authorization": "Bearer secret"}
	put := func(body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("PUT", "/api/settings/alerts", strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer secret")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}
	if rec := do(h, "GET", "/api/settings/alerts", nil); rec.Code != http.StatusUnauthorized {
		t.Fatalf("sans jeton : %d", rec.Code)
	}
	if rec := put(`{"discordWebhook":"https://evil.example/x"}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("webhook hors Discord : %d", rec.Code)
	}
	if rec := put(`{"discordWebhook":"https://discord.com/api/webhooks/1234/abcdefghijkl"}`); rec.Code != http.StatusOK {
		t.Fatalf("webhook valide : %d %s", rec.Code, rec.Body)
	}
	// le code du téléphone est un secret : jamais sans jeton
	if rec := do(h, "GET", "/api/settings/alerts/phone", nil); rec.Code != http.StatusUnauthorized || strings.Contains(rec.Body.String(), "hune-secret") {
		t.Fatalf("code du téléphone sans jeton : %d", rec.Code)
	}
	if rec := do(h, "GET", "/api/settings/alerts/phone", auth); !strings.Contains(rec.Body.String(), "hune-secret") {
		t.Fatalf("code du téléphone : %d %s", rec.Code, rec.Body)
	}
	rec := do(h, "GET", "/api/settings/alerts", auth)
	var p alerts.Public
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil || !p.DiscordConfigured {
		t.Fatalf("réglages : %s", rec.Body)
	}
}
