package tidy

// Essai avec un vrai navigateur et la vraie extension :
//
//	HUNE_TEST_BROWSER=/chemin/chrome go test ./internal/tidy -run RealBrowser -v
//
// Chrome de Google refuse --load-extension depuis 2025 : prendre Chromium ou Edge.

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/modes"
)

func TestRealBrowser(t *testing.T) {
	exe := os.Getenv("HUNE_TEST_BROWSER")
	if exe == "" {
		t.Skip("HUNE_TEST_BROWSER absent")
	}
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprintf(w, "<title>Page %s</title>", r.URL.Path)
	}))
	defer site.Close()

	f := &fakeApps{open: []modes.OpenApp{}}
	m, srv, _ := setup(t, f)
	m.wake = 60 * time.Second
	dir := t.TempDir()
	m.link.dir, m.link.url = filepath.Join(dir, "ext"), srv.URL
	if err := m.link.install(); err != nil {
		t.Fatal(err)
	}
	profile, err := os.MkdirTemp("", "hune-profil") // pas TempDir : le navigateur y écrit encore en se fermant
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(profile)
	var cmd *exec.Cmd
	start := func(urls ...string) {
		cmd = exec.Command(exe, append([]string{"--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--load-extension=" + m.link.dir}, urls...)...)
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
	}
	defer func() { _ = cmd.Process.Kill() }()

	ctx := context.Background()
	tabs := func(want int) TabGroup {
		t.Helper()
		var g []TabGroup
		for end := time.Now().Add(60 * time.Second); time.Now().Before(end); time.Sleep(300 * time.Millisecond) {
			if g = m.link.tabs(ctx); len(g) == 1 && len(g[0].Tabs) == want && g[0].Tabs[want-1].Title != "" {
				return g[0]
			}
		}
		t.Fatalf("%d onglets attendus, reçu %+v", want, g)
		return TabGroup{}
	}
	tidy := func(g TabGroup, ids ...int) Report {
		t.Helper()
		rep, err := m.Tidy(ctx, Request{Tabs: []struct {
			Client string `json:"client"`
			IDs    []int  `json:"ids"`
		}{{g.Client, ids}}})
		if err != nil {
			t.Fatal(err)
		}
		return rep
	}

	// La page de Hune (srv) est ouverte aussi : elle ne doit ni être listée, ni être fermée.
	start(site.URL+"/1", site.URL+"/2", site.URL+"/3", srv.URL+"/")
	g := tabs(3)
	t.Logf("navigateur reconnu : %s (%s)", m.link.browserOf(g.Client), g.Label)
	rep := tidy(g, g.Tabs[0].ID, g.Tabs[1].ID)
	if rep.Tabs != 2 || rep.TabsLeft != 0 {
		t.Fatalf("rangement : %+v", rep)
	}
	g = tabs(1)
	if back, err := m.Reopen(ctx, rep.Stash); err != nil || back.Tabs != 2 {
		t.Fatalf("retour : %+v, %v", back, err)
	}
	g = tabs(3)
	for _, tab := range g.Tabs {
		t.Logf("%d %s %q", tab.Window, tab.URL, tab.Title)
	}

	// Navigateur fermé entre-temps : Hune le relance et attend l'extension.
	rep = tidy(g, g.Tabs[0].ID, g.Tabs[1].ID, g.Tabs[2].ID)
	if rep.Tabs != 3 {
		t.Fatalf("rangement complet : %+v", rep)
	}
	_ = cmd.Process.Kill()
	_ = cmd.Wait()
	for end := time.Now().Add(20 * time.Second); len(m.link.all()) > 0; time.Sleep(100 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("extension encore branchée")
		}
	}
	f.onOpen = func() { start() }
	if back, err := m.Reopen(ctx, rep.Stash); err != nil || back.Tabs != 3 {
		t.Fatalf("retour après relance : %+v, %v", back, err)
	}
	tabs(3)
}

// Comme installée depuis une boutique : pas de hune.json, la liaison se fait par « Accepter ».
// L'extension cherche alors Hune sur son adresse habituelle : le port 8484 doit être libre.
func TestRealBrowserStore(t *testing.T) {
	exe := os.Getenv("HUNE_TEST_BROWSER")
	if exe == "" {
		t.Skip("HUNE_TEST_BROWSER absent")
	}
	m, srv, _ := setup(t, &fakeApps{open: []modes.OpenApp{}})
	ln, err := net.Listen("tcp", "127.0.0.1:8484")
	if err != nil {
		t.Skipf("port 8484 pris : %v", err)
	}
	hune := httptest.NewUnstartedServer(srv.Config.Handler)
	hune.Listener.Close()
	hune.Listener = ln
	hune.Start()
	defer hune.Close()

	m.link.dir = filepath.Join(t.TempDir(), "ext")
	if err := m.link.install(); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(m.link.dir, "hune.json")); err != nil {
		t.Fatal(err)
	}
	profile, err := os.MkdirTemp("", "hune-profil")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(profile)
	cmd := exec.Command(exe, "--user-data-dir="+profile, "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--load-extension="+m.link.dir, srv.URL+"/page")
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = cmd.Process.Kill(); _ = cmd.Wait() }()

	until := func(what string, ok func() bool) {
		t.Helper()
		for end := time.Now().Add(60 * time.Second); !ok(); time.Sleep(200 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatal(what)
			}
		}
	}
	until("aucune demande reçue", func() bool { return len(m.link.pairings()) == 1 })
	p := m.link.pairings()[0]
	t.Logf("%s demande à se brancher", p.Label)
	if g := m.link.tabs(context.Background()); len(g) != 0 {
		t.Fatalf("onglets lus avant l'accord : %+v", g)
	}
	if err := m.link.decide(p.ID, true); err != nil {
		t.Fatal(err)
	}
	until("onglets jamais reçus après l'accord", func() bool {
		g := m.link.tabs(context.Background())
		return len(g) == 1 && len(g[0].Tabs) == 1
	})

	// Liaison coupée (Hune relancé) : la clé gardée suffit, sans redemander.
	m.link.get(p.ID).conn.CloseNow()
	until("liaison toujours là", func() bool { return m.link.get(p.ID) == nil })
	until("pas revenue toute seule", func() bool { return m.link.get(p.ID) != nil })
}
