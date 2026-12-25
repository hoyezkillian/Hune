package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/savings"
)

func newSavings(t *testing.T) *savings.Module {
	t.Helper()
	m, err := savings.New(filepath.Join(t.TempDir(), "savings.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	return m
}

func week(t *testing.T, m *savings.Module) savings.Totals {
	t.Helper()
	ov, err := m.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return ov.Week
}

// Une route renommée ne serait plus comptée, sans aucune erreur : on vérifie qu'elles existent.
func TestSavingsRulesMatchRealRoutes(t *testing.T) {
	var src strings.Builder
	err := filepath.WalkDir("../../internal", func(p string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(p, ".go") || strings.HasSuffix(p, "_test.go") {
			return err
		}
		b, err := os.ReadFile(p)
		src.Write(b)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	for pattern := range savingsRules(func() bool { return true }) {
		if !strings.Contains(src.String(), `add("`+pattern+`"`) {
			t.Errorf("route inconnue : %s", pattern)
		}
	}
}

func TestSavingsRules(t *testing.T) {
	cases := []struct {
		name, pattern, in, out string
		want                   savings.Totals
	}{
		{"scene", "POST /api/live/obs/switch", `{}`, ``, savings.Totals{Apps: 1}},
		{"live with title", "POST /api/live/start", `{"title":"Go","gameId":"","startObs":true}`, `{"warnings":[]}`, savings.Totals{Apps: 1, Tabs: 1}},
		{"live, title refused", "POST /api/live/start", `{"title":"Go","startObs":true}`, `{"warnings":["Twitch : non"]}`, savings.Totals{Apps: 1}},
		{"live without obs or title", "POST /api/live/start", `{"title":"","startObs":false}`, `{"warnings":[]}`, savings.Totals{}},
		{"programs closed before a live", "POST /api/live/close", `{"names":["chrome","teams"]}`, `{"closed":31,"programs":2}`, savings.Totals{ClosedApps: 2}},
		{"videos found", "POST /api/gaming/search", `{}`, `{"youtube":[{"id":"a"}]}`, savings.Totals{Tabs: 1}},
		{"only links to open", "POST /api/gaming/search", `{}`, `{"youtube":[],"links":{"youtube":"x"}}`, savings.Totals{}},
		{"deals", "POST /api/gaming/deals/refresh", ``, `{"state":"ok"}`, savings.Totals{Tabs: 1}},
		{"steam down", "POST /api/gaming/deals/refresh", ``, `{"state":"error"}`, savings.Totals{}},
		{"links checked", "POST /api/scam/links", `{}`, `[{"checked":false},{"checked":true}]`, savings.Totals{Tabs: 1}},
		{"offline", "POST /api/scam/links", `{}`, `[{"checked":false}]`, savings.Totals{}},
		{"nothing to clean", "POST /api/care/clean", `{}`, `{"freedBytes":0,"trashedCount":0}`, savings.Totals{}},
		{"cleaned", "POST /api/care/clean", `{}`, `{"freedBytes":12,"trashedCount":0}`, savings.Totals{Apps: 1}},
		{"program still open", "POST /api/care/close", `{}`, `{"closed":false}`, savings.Totals{}},
		{"program closed", "POST /api/care/close", `{}`, `{"closed":true}`, savings.Totals{Apps: 1, ClosedApps: 1}},
		{"address blocked", "POST /api/actions", `{"kind":"block"}`, `{}`, savings.Totals{Apps: 1}},
		{"window opened only", "POST /api/actions", `{"kind":"open-defender"}`, `{}`, savings.Totals{}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := newSavings(t)
			h := m.Watch(savingsRules(func() bool { return true }))(c.pattern, func(w http.ResponseWriter, r *http.Request) {
				_, _ = io.ReadAll(r.Body)
				_, _ = w.Write([]byte(c.out))
			})
			h(httptest.NewRecorder(), httptest.NewRequest("POST", "/", strings.NewReader(c.in)))
			if got := week(t, m); got != c.want {
				t.Errorf("got %+v, want %+v", got, c.want)
			}
		})
	}
}

func TestChatCountsOnlyWhenFollowedDuringALive(t *testing.T) {
	m := newSavings(t)
	now, live := time.Now(), false
	poll := chatWatch(func() bool { return live }, func() time.Time { return now })
	watch := func(d, every time.Duration) {
		for end := now.Add(d); now.Before(end); now = now.Add(every) {
			poll(m, nil, nil)
		}
	}
	// Pas en live, puis des coups d'œil espacés : rien.
	watch(20*time.Minute, 25*time.Second)
	live = true
	watch(20*time.Minute, 2*time.Minute)
	watch(3*time.Minute, 25*time.Second)
	if got := week(t, m); got.Tabs != 0 {
		t.Fatalf("too early: %+v", got)
	}
	watch(4*time.Minute, 25*time.Second)
	if got := week(t, m); got.Tabs != 1 {
		t.Fatalf("chat followed for 5 min: %+v", got)
	}
}

func TestSavingsHooks(t *testing.T) {
	m := newSavings(t)
	press := countShortcuts(m)
	press("live:stream", "appuie encore une fois pour lancer le live")
	press("mode:game", "lancé")
	countUpload(m, editor.UploadResult{Platform: "YouTube"})
	countEditor(m)("upload")
	if got := week(t, m); got != (savings.Totals{}) {
		t.Fatalf("nothing was done yet: %+v", got)
	}
	press("live:stream", "lancé")
	press("scene:Pause", "affichée")
	countUpload(m, editor.UploadResult{Platform: "TikTok", OK: true})
	countEditor(m)("export")
	countModes(m)([]modes.Result{{Name: "Teams", Action: "closed"}, {Name: "Word", Action: "waiting"}, {Name: "Steam", Action: "opened"}})
	if got, want := week(t, m), (savings.Totals{Apps: 2, Tabs: 1, ClosedApps: 1}); got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
