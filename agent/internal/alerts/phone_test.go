package alerts

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/security"
)

func phoneNotifier(t *testing.T, url string) *Notifier {
	t.Helper()
	t.Setenv("HUNE_DISCORD_WEBHOOK", "")
	n, err := New(filepath.Join(t.TempDir(), "config.json"), "mon-pc")
	if err != nil {
		t.Fatal(err)
	}
	n.ntfyURL = url
	return n
}

func turnPhone(t *testing.T, n *Notifier, on bool) {
	t.Helper()
	if err := n.Update(Change{Phone: &on}); err != nil {
		t.Fatal(err)
	}
}

func TestPhoneTopic(t *testing.T) {
	n := phoneNotifier(t, "")
	if _, err := n.Phone(); err != ErrPhoneOff {
		t.Fatalf("coupé au départ : %v", err)
	}
	turnPhone(t, n, true)
	first, _ := n.Phone()
	if !regexp.MustCompile(`^hune(-[0-9a-z]{4}){4}$`).MatchString(first.Topic) {
		t.Errorf("code : %q", first.Topic)
	}
	if b, _ := json.Marshal(n.Public()); strings.Contains(string(b), first.Topic) {
		t.Errorf("le code ne doit pas être dans les réglages publics : %s", b)
	}
	turnPhone(t, n, true) // déjà relié : on garde le même code, le téléphone reste abonné
	if again, _ := n.Phone(); again != first {
		t.Errorf("code changé : %q puis %q", first, again)
	}
	if err := n.Update(Change{MinSeverity: "warning"}); err != nil || !n.Public().PhoneConfigured {
		t.Errorf("un autre réglage a coupé le téléphone (%v)", err)
	}
	if reread, err := New(n.path, "mon-pc"); err != nil || !reread.Public().PhoneConfigured {
		t.Errorf("réglage non gardé (%v)", err)
	}
	turnPhone(t, n, false)
	turnPhone(t, n, true)
	if next, _ := n.Phone(); next == first {
		t.Error("retirer puis relier doit donner un nouveau code")
	}
}

func TestNotifyPhone(t *testing.T) {
	var got []push
	code := http.StatusOK
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p push
		_ = json.NewDecoder(r.Body).Decode(&p)
		got = append(got, p)
		w.WriteHeader(code)
	}))
	defer srv.Close()
	n := phoneNotifier(t, srv.URL)
	events := []security.Event{{Severity: "critical", Message: "Disque plein", User: "killian", SourceIP: "1.2.3.4", Time: time.Now()}}
	for range 4 {
		events = append(events, events[0])
	}
	n.Notify(context.Background(), events)
	if len(got) != 0 {
		t.Fatal("rien ne doit partir tant que le téléphone n'est pas relié")
	}
	turnPhone(t, n, true)
	n.Notify(context.Background(), events)
	if len(got) != 1 || got[0].Priority != 4 || !strings.Contains(got[0].Message, "Disque plein") || !strings.Contains(got[0].Message, "2 de plus") {
		t.Fatalf("une seule notification pour tout le relevé : %+v", got)
	}
	if b, _ := json.Marshal(got); strings.Contains(string(b), "1.2.3.4") || strings.Contains(string(b), "killian") {
		t.Errorf("ni compte ni adresse IP chez ntfy : %s", b)
	}
	if p := n.Public(); p.PhoneLastSent == nil || p.PhoneLastError != "" || p.LastSent != nil {
		t.Errorf("état après envoi : %+v", p)
	}
	code = http.StatusTooManyRequests
	if err := n.TestPhone(context.Background()); err == nil || n.Public().PhoneLastError == "" {
		t.Error("un refus de ntfy doit se voir")
	}
}

// Essai avec un vrai serveur ntfy : HUNE_TEST_NTFY=http://127.0.0.1:2586 go test ./internal/alerts -run RealNtfy
func TestRealNtfy(t *testing.T) {
	url := os.Getenv("HUNE_TEST_NTFY")
	if url == "" {
		t.Skip("HUNE_TEST_NTFY absent")
	}
	n := phoneNotifier(t, url)
	turnPhone(t, n, true)
	if err := n.TestPhone(context.Background()); err != nil {
		t.Fatal(err)
	}
	n.Notify(context.Background(), []security.Event{{Severity: "critical", Message: "Pare-feu désactivé", Time: time.Now()}})
	link, _ := n.Phone()
	res, err := http.Get(url + "/" + link.Topic + "/json?poll=1&sched=1")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if !strings.Contains(string(b), "Hune est relié à ce téléphone") || !strings.Contains(string(b), "Urgence sur mon-pc") || !strings.Contains(string(b), "Pare-feu désactivé") {
		t.Errorf("reçu : %s", b)
	}
	t.Logf("%s", b)
}

func TestTooMany(t *testing.T) {
	daily := tooMany(strings.NewReader(`{"code":42908,"http":429}`))
	burst := tooMany(strings.NewReader(`{"code":42901,"http":429}`))
	if !strings.Contains(daily.Error(), "demain") || strings.Contains(burst.Error(), "demain") {
		t.Errorf("limite du jour : %v ; trop d'un coup : %v", daily, burst)
	}
}

func TestPhoneHint(t *testing.T) {
	n := &Notifier{s: Settings{PhoneTopic: "hune-ab12-cd34-ef56-gh78"}}
	if h := n.Public().PhoneHint; h != "…gh78" {
		t.Errorf("fin du code seulement : %q", h)
	}
}
