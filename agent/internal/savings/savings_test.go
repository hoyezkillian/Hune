package savings

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func newTest(t *testing.T) (*Module, *time.Time) {
	t.Helper()
	m, err := New(filepath.Join(t.TempDir(), "savings.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close() })
	at := time.Date(2026, 12, 25, 20, 0, 0, 0, time.Local)
	m.now = func() time.Time { return at }
	return m, &at
}

func TestSameAppCountsOncePerDay(t *testing.T) {
	m, at := newTest(t)
	for range 10 {
		m.Done("obs")
	}
	m.Done("slow")          // même appli :
	m.Done("close-program") // le Gestionnaire des tâches
	m.Done("twitch-chat")
	m.Done("twitch-channel")
	*at = at.AddDate(0, 0, 1)
	m.Done("obs")
	m.Done("inconnu")
	m.Closed(3, 5)
	m.Closed(0, 1)

	ov, err := m.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	want := Totals{Apps: 3, Tabs: 1, ClosedApps: 3, ClosedTabs: 6}
	if ov.Week != want || ov.Total != want || ov.Since != "2026-12-25" {
		t.Errorf("week %+v, total %+v, since %s", ov.Week, ov.Total, ov.Since)
	}
	if !reflect.DeepEqual(ov.Apps, []Saved{
		{"OBS", 2, []string{"scènes, son, live"}},
		{"Gestionnaire des tâches", 1, []string{"programme fermé", "cause d’un PC lent cherchée"}},
	}) {
		t.Errorf("apps %+v", ov.Apps)
	}
	if len(ov.Tabs) != 1 || ov.Tabs[0].Days != 1 || len(ov.Tabs[0].Did) != 2 {
		t.Errorf("tabs %+v", ov.Tabs)
	}
	if len(ov.Days) != 7 || ov.Days[5] != (Day{"2026-12-25", 2, 1}) || ov.Days[6] != (Day{"2026-12-26", 1, 0}) {
		t.Errorf("days %+v", ov.Days)
	}
}

func TestOldDaysLeaveTheWeekButStayInTheTotal(t *testing.T) {
	m, at := newTest(t)
	m.Done("obs")
	m.Closed(2, 0)
	*at = at.AddDate(0, 0, 7)
	ov, err := m.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if ov.Week != (Totals{}) || ov.Total != (Totals{Apps: 1, ClosedApps: 2}) || len(ov.Apps) != 0 {
		t.Errorf("%+v", ov)
	}
}

func TestWatchCountsOnlySuccess(t *testing.T) {
	m, _ := newTest(t)
	watch := m.Watch(map[string]Rule{"POST /x": Did("obs")})
	call := func(pattern string, code int) {
		watch(pattern, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(code) })(
			httptest.NewRecorder(), httptest.NewRequest("POST", "/x", strings.NewReader("{}")))
	}
	call("POST /x", http.StatusBadGateway)
	call("POST /y", http.StatusOK)
	if ov, _ := m.Overview(context.Background()); ov.Week != (Totals{}) {
		t.Fatalf("counted a failure: %+v", ov.Week)
	}
	call("POST /x", http.StatusNoContent)
	if ov, _ := m.Overview(context.Background()); ov.Week.Apps != 1 {
		t.Fatalf("success not counted: %+v", ov.Week)
	}
}
