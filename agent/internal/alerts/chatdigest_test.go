package alerts

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/security"
)

func TestPhoneKinds(t *testing.T) {
	got := make(chan push, 10)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p push
		_ = json.NewDecoder(r.Body).Decode(&p)
		got <- p
	}))
	defer srv.Close()
	n := phoneNotifier(t, srv.URL)
	turnPhone(t, n, true)
	ctx := context.Background()
	if k := n.Public().PhoneKinds; !k[KindSecurity] || !k[KindLive] || !k[KindUpload] || k[KindChat] || len(k) != 4 {
		t.Fatalf("au départ, tout sauf le chat : %v", k)
	}
	n.SendPhone(ctx, KindChat, Message{Title: "chat"})
	n.SendPhone(ctx, KindLive, Message{Title: "live", Link: "https://www.twitch.tv/keywoz"})
	if p := <-got; p.Title != "live" || p.Click == "" {
		t.Errorf("reçu : %+v", p)
	}
	if err := n.Update(Change{PhoneKinds: map[string]bool{KindSecurity: false}}); err != nil {
		t.Fatal(err)
	}
	if k := n.Public().PhoneKinds; k[KindSecurity] || !k[KindLive] {
		t.Errorf("un seul type devait changer : %v", k)
	}
	n.Notify(ctx, []security.Event{{Severity: "critical", Message: "x", Time: time.Now()}})
	if len(got) != 0 {
		t.Error("alertes de sécurité coupées, mais une est partie")
	}
	if err := n.Update(Change{PhoneKinds: map[string]bool{"nimporte": true}}); err == nil {
		t.Error("type inconnu accepté")
	}
}

func TestChatDigest(t *testing.T) {
	got := make(chan push, 50)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p push
		_ = json.NewDecoder(r.Body).Decode(&p)
		got <- p
	}))
	defer srv.Close()
	n := phoneNotifier(t, srv.URL)
	turnPhone(t, n, true)
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	d := NewChatDigest(ctx, n)
	d.first, d.gaps = 10*time.Millisecond, []time.Duration{300 * time.Millisecond}

	d.Add("lea", "coucou") // chat coupé par défaut
	time.Sleep(50 * time.Millisecond)
	if len(got) != 0 {
		t.Fatal("le chat est parti sans avoir été activé")
	}
	if err := n.Update(Change{PhoneKinds: map[string]bool{KindChat: true}}); err != nil {
		t.Fatal(err)
	}
	d.Add("lea", "coucou")
	if p := <-got; p.Message != "lea : coucou" {
		t.Errorf("premier message : %+v", p)
	}
	for i := range 20 {
		d.Add("max", fmt.Sprint("message ", i))
	}
	if p := <-got; !strings.HasPrefix(p.Title, "20 nouveaux") || !strings.Contains(p.Message, "message 19") || strings.Contains(p.Message, "message 16") {
		t.Errorf("regroupement : %+v", p)
	}
	time.Sleep(400 * time.Millisecond) // une pause : le suivant repart tout de suite
	start := time.Now()
	d.Add("lea", "re")
	if <-got; time.Since(start) > 200*time.Millisecond {
		t.Error("après une pause, un message doit arriver aussitôt")
	}
}

func TestChatDigestDailyLimit(t *testing.T) {
	d := &ChatDigest{}
	now := time.Date(2026, 12, 24, 21, 0, 0, 0, time.Local)
	sent := func(at time.Time) bool {
		d.count, d.last = 1, []string{"lea : salut"}
		m, ok := d.take(at)
		return ok && m.Title != ""
	}
	for i := range chatPerDay {
		if !sent(now) {
			t.Fatalf("arrêté trop tôt : %d", i)
		}
	}
	if sent(now) {
		t.Error("le quota du jour n'arrête pas le chat")
	}
	if !sent(now.Add(24 * time.Hour)) {
		t.Error("le lendemain, le chat doit repartir")
	}
}
