package brief

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

var now = time.Date(2026, 12, 10, 8, 0, 0, 0, time.Local)

func TestBuildQuietMorning(t *testing.T) {
	b := Build(Facts{Now: now, Name: "Keywoz", PC: PCFacts{RAMPercent: 41}})
	if b.Greeting != "Bonjour Keywoz" || b.Headline != "Tout roule." || b.Date != "2026-12-10" {
		t.Fatalf("%+v", b)
	}
	if len(b.Items) != 2 || !strings.Contains(b.Items[0].Text, "Nuit calme") {
		t.Fatalf("items : %+v", b.Items)
	}
}

func TestBuildPutsProblemsFirstAndMentionsTonightsLive(t *testing.T) {
	last := now.Add(-26 * time.Hour)
	f := Facts{Now: now,
		Security: SecurityFacts{Failed24h: 12, TopSource: "203.0.113.7", TopFailures: 9},
		PC:       PCFacts{Disks: []Disk{{Mount: "D:", Percent: 98, FreeGB: 9, Critical: true}}},
		Twitch:   TwitchFacts{PlansToday: []Plan{{At: now.Add(12 * time.Hour), Title: "Malenia no hit", Game: "ELDEN RING"}}, LastLive: &LiveRecap{Game: "ELDEN RING", Minutes: 130, Peak: 48, Avg: 31}},
		Gaming:   GamingFacts{YesterdayMinutes: 95, WeekMinutes: 300, LastGame: "ELDEN RING", LastPlayed: &last, Goals: []string{"Battre Malenia"}},
	}
	b := Build(f)
	if b.Headline != "Un point à régler en priorité, et live ce soir." {
		t.Fatalf("titre : %s", b.Headline)
	}
	all := b.plain()
	for _, want := range []string{"12 échecs de connexion", "203.0.113.7 (9)", "Disque D: plein à 98 %", "Live prévu à 20 h 00 : Malenia no hit", "pic à 48", "Hier : 1 h 35 de jeu, 5 h cette semaine", "Objectif en cours : Battre Malenia"} {
		if !strings.Contains(all, want) {
			t.Errorf("il manque %q dans :\n%s", want, all)
		}
	}
}

func TestDue(t *testing.T) {
	if Due(now.Add(-time.Hour), 8, nil) {
		t.Fatal("avant l'heure : pas de brief")
	}
	if !Due(now, 8, nil) || !Due(now, 8, &Brief{Date: "2026-12-09"}) {
		t.Fatal("l'heure est passée : brief attendu")
	}
	if Due(now.Add(3*time.Hour), 8, &Brief{Date: "2026-12-10"}) {
		t.Fatal("déjà fait aujourd'hui")
	}
}

type fakeAI struct {
	text string
	err  error
	got  string
}

func (a *fakeAI) Generate(_ context.Context, _, prompt string) (string, error) {
	a.got = prompt
	return a.text, a.err
}

func TestMakeUsesAIAndKeepsListWhenItFails(t *testing.T) {
	ai := &fakeAI{text: "**Grosse journée !**\n- live à 20 h"}
	gather := func(context.Context) Facts {
		return Facts{Now: now, Gaming: GamingFacts{WeekMinutes: 60, TopGame: "Hades II"}}
	}
	m := New(filepath.Join(t.TempDir(), "brief.json"), gather, func() (Writer, string, bool) { return ai, "claude-opus-5-5", true })
	b, err := m.Make(context.Background(), false)
	if err != nil || b.AIText != "**Grosse journée !**\n- live à 20 h" || b.Model != "claude-opus-5-5" {
		t.Fatalf("%+v %v", b, err)
	}
	if !strings.Contains(ai.got, "1 h de jeu cette semaine, surtout Hades II") {
		t.Fatalf("l'IA doit recevoir les points relevés : %s", ai.got)
	}
	ai.err = errors.New("clé Anthropic refusée")
	b, _ = m.Make(context.Background(), false)
	if b.AIText != "" || b.AIError == "" || len(b.Items) == 0 {
		t.Fatalf("sans IA, la liste reste : %+v", b)
	}
	// relu depuis le disque
	m2 := New(m.path, gather, func() (Writer, string, bool) { return nil, "", false })
	if m2.f.Last == nil || m2.f.Last.AIError != "clé Anthropic refusée" {
		t.Fatal("le dernier brief doit être gardé dans brief.json")
	}
}

func TestSettingsRejectNonDiscordWebhook(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "brief.json"), nil, func() (Writer, string, bool) { return nil, "", false })
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	put := func(body string) int {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/brief/settings", strings.NewReader(body)))
		return rec.Code
	}
	if c := put(`{"webhook":"https://evil.example/hook"}`); c != http.StatusBadRequest {
		t.Fatalf("webhook étranger accepté : %d", c)
	}
	if c := put(`{"discord":true}`); c != http.StatusBadRequest {
		t.Fatalf("Discord sans webhook accepté : %d", c)
	}
	if c := put(`{"hour":7,"webhook":"https://discord.com/api/webhooks/123/abcdefghijkl","discord":true}`); c != http.StatusOK {
		t.Fatalf("réglage valable refusé : %d", c)
	}
	if p := m.public(); p.Hour != 7 || !p.Discord || p.DiscordHint != "…ijkl" {
		t.Fatalf("%+v", p)
	}
}

type onlineFakeAI struct{ fakeAI }

func (*onlineFakeAI) OnThisPC() bool { return false }

func TestOnlineAINeverGetsIPAddresses(t *testing.T) {
	ai := &onlineFakeAI{fakeAI{text: "ok"}}
	gather := func(context.Context) Facts {
		return Facts{Now: now, Security: SecurityFacts{Failed24h: 12, TopSource: "203.0.113.7", TopFailures: 9}}
	}
	m := New(filepath.Join(t.TempDir(), "brief.json"), gather, func() (Writer, string, bool) { return ai, "x", true })
	b, _ := m.Make(context.Background(), false)
	if strings.Contains(ai.got, "203.0.113.7") || !strings.Contains(ai.got, "12 échecs") {
		t.Fatalf("envoyé à l'IA en ligne : %s", ai.got)
	}
	if !strings.Contains(b.plain(), "203.0.113.7") {
		t.Fatal("la liste affichée dans Hune garde l'adresse")
	}
}
