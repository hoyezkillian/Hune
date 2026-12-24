package alerts

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/security"
)

func TestPick(t *testing.T) {
	now := time.Now()
	evs := []security.Event{
		{ID: "old", Severity: "critical", Time: now.Add(-time.Hour)}, // trop ancien
		{ID: "warn", Severity: "warning", Time: now},
		{ID: "crit", Severity: "critical", Time: now},
		{ID: "ok", Severity: "ok", Time: now},
	}
	if got := Pick(evs, "critical", now); len(got) != 1 || got[0].ID != "crit" {
		t.Errorf("critiques seulement : %+v", got)
	}
	if got := Pick(evs, "warning", now); len(got) != 2 || got[0].ID != "crit" || got[1].ID != "warn" {
		t.Errorf("avertissements aussi, critiques d'abord : %+v", got)
	}
}

func TestUpdateKeepsSecretPrivate(t *testing.T) {
	t.Setenv("HUNE_DISCORD_WEBHOOK", "")
	path := filepath.Join(t.TempDir(), "config.json")
	n, err := New(path, "pc")
	if err != nil {
		t.Fatal(err)
	}
	bad := "https://evil.example/api/webhooks/123"
	if err := n.Update(Change{DiscordWebhook: &bad}); err != ErrInvalidWebhook {
		t.Fatalf("adresse hors Discord acceptée : %v", err)
	}
	hook := "https://discord.com/api/webhooks/123456/secret-token-abcd"
	if err := n.Update(Change{DiscordWebhook: &hook, MinSeverity: "warning"}); err != nil {
		t.Fatal(err)
	}
	p := n.Public()
	if !p.DiscordConfigured || p.DiscordHint != "…abcd" || p.MinSeverity != "warning" {
		t.Errorf("réglages publics : %+v", p)
	}
	if b, _ := json.Marshal(p); strings.Contains(string(b), "secret-token") {
		t.Errorf("le secret ne doit jamais sortir : %s", b)
	}
	// relu depuis le fichier
	n2, _ := New(path, "pc")
	if n2.Public().DiscordHint != "…abcd" {
		t.Errorf("réglages non sauvegardés")
	}
	if fi, _ := os.Stat(path); fi.Mode().Perm()&0o077 != 0 && os.PathSeparator == '/' {
		t.Errorf("config.json lisible par les autres : %v", fi.Mode())
	}
}

func TestSend(t *testing.T) {
	var got message
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()
	n := &Notifier{client: srv.Client()}
	m := buildMessage("srv-home", []security.Event{{Severity: "critical", Message: "Pare-feu désactivé", SourceIP: "1.2.3.4", Time: time.Now()}})
	if err := n.send(context.Background(), srv.URL, m); err != nil {
		t.Fatal(err)
	}
	if len(got.Embeds) != 1 || !strings.Contains(got.Embeds[0].Description, "1.2.3.4") {
		t.Errorf("message reçu : %+v", got)
	}
}
