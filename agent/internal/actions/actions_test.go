package actions

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"path/filepath"
	"strings"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/elevate"
	"github.com/hoyezkillian/hune/agent/internal/security"
)

type fakeSec struct{ r security.Report }

func (f *fakeSec) Report() security.Report { return f.r }
func (f *fakeSec) Refresh(context.Context) {}

// newTest : un module dont les actions sont seulement notées, jamais faites.
func newTest(t *testing.T) (*Module, *[]string, *[]security.Event) {
	t.Helper()
	var calls []string
	var events []security.Event
	sec := &fakeSec{security.Report{MachineID: "pc", Services: security.ServiceList{Items: []security.Service{
		{Name: "WinDefend", Expected: "running", State: "stopped"}, {Name: "TermService", Expected: "stopped", State: "running"},
	}}}}
	m, err := New(filepath.Join(t.TempDir(), "actions.json"), sec, func(e []security.Event) { events = append(events, e...) })
	if err != nil {
		t.Fatal(err)
	}
	m.elevated = nil
	m.forbid = func() []netip.Addr { return []netip.Addr{netip.MustParseAddr("192.168.1.1")} }
	m.perform = func(_ context.Context, kind, target string) error { calls = append(calls, kind+" "+target); return nil }
	return m, &calls, &events
}

func TestBlockAndUnblock(t *testing.T) {
	m, calls, events := newTest(t)
	ctx := context.Background()
	if _, err := m.Do(ctx, Block, " ::ffff:185.220.101.47 ", nil); err != nil {
		t.Fatal(err)
	}
	if !m.IsBlocked("185.220.101.47") || !m.IsBlocked("::ffff:185.220.101.47") || m.IsBlocked("compte root") {
		t.Fatal("IsBlocked")
	}
	again, err := New(m.path, m.sec, nil) // relancé : la liste est gardée
	if err != nil || !again.IsBlocked("185.220.101.47") {
		t.Fatalf("not saved: %v", err)
	}
	if _, err := m.Do(ctx, Unblock, "185.220.101.47", nil); err != nil || len(m.List()) != 0 {
		t.Fatalf("unblock: %v %v", err, m.List())
	}
	if got := strings.Join(*calls, "|"); got != "block 185.220.101.47|unblock 185.220.101.47" {
		t.Fatal(got)
	}
	if len(*events) != 2 || (*events)[0].Kind != "action" || (*events)[0].Severity != "ok" {
		t.Fatalf("events: %+v", *events)
	}
}

func TestRefusals(t *testing.T) {
	m, calls, _ := newTest(t)
	client := []netip.Addr{netip.MustParseAddr("100.64.0.7")}
	for _, c := range [][2]string{
		{Block, "127.0.0.1"}, {Block, "::1"}, {Block, "0.0.0.0"}, {Block, "255.255.255.255"}, {Block, "1.2.3.4 & calc"}, {Block, "compte root"},
		{Block, "10.0.0.0/8"}, {Block, "192.168.1.1"}, {Block, "100.64.0.7"}, {Unblock, "8.8.4.4"},
		{StopService, "WinDefend"}, {StartService, "TermService"}, {StartService, "autre"},
	} {
		if _, err := m.Do(context.Background(), c[0], c[1], client); err == nil {
			t.Errorf("%v accepted", c)
		}
	}
	if len(*calls) != 0 {
		t.Fatal(*calls)
	}
}

func TestPerformRechecksTarget(t *testing.T) {
	for _, c := range [][2]string{{CloseProgram, "svchost.exe"}, {CloseProgram, "Hune.exe"}, {CloseProgram, ""}, {StartService, "a b"}, {StartService, "-x"},
		{FirewallOn, "all"}, {"format", "C:"}, {Block, "127.0.0.1"}} {
		if err := Perform(context.Background(), c[0], c[1]); err == nil || errors.Is(err, ErrAdmin) {
			t.Errorf("%v: %v", c, err)
		}
	}
	if err := Perform(context.Background(), CloseProgram, "programme-qui-n-existe-pas"); !errors.Is(err, ErrNotRunning) {
		t.Error(err)
	}
}

// Sans les droits, l'agent passe par une copie en administrateur ; « Non » ne change rien.
func TestElevation(t *testing.T) {
	m, _, events := newTest(t)
	m.perform = func(context.Context, string, string) error { return ErrAdmin }
	post := func() *httptest.ResponseRecorder {
		mux := http.NewServeMux()
		m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/actions", strings.NewReader(`{"kind":"block","target":"45.95.147.12"}`)))
		return w
	}
	if w := post(); w.Code != http.StatusForbidden {
		t.Fatalf("no rights: %d", w.Code)
	}
	m.elevated = func([]string) (int, error) { return 0, elevate.ErrCancelled }
	if w := post(); w.Code != http.StatusConflict || m.IsBlocked("45.95.147.12") || len(*events) != 0 {
		t.Fatalf("cancelled: %d", w.Code)
	}
	var args []string
	m.elevated = func(a []string) (int, error) { args = a; return exitOK, nil }
	if w := post(); w.Code != http.StatusOK || !m.IsBlocked("45.95.147.12") {
		t.Fatalf("accepted: %d %s", w.Code, w.Body)
	}
	if strings.Join(args, " ") != "-do block -target 45.95.147.12" {
		t.Fatal(args)
	}
	m.elevated = func([]string) (int, error) { return exitDenied, nil }
	if _, err := m.Do(context.Background(), StartService, "WinDefend", nil); !errors.Is(err, errRefused) {
		t.Fatal(err)
	}
}
