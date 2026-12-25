package modes

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// fakeDesk imite Windows. stubborn : garde sa fenêtre (« Enregistrer ? »).
// tray : la fenêtre se cache mais le programme reste.
type fakeDesk struct {
	apps                   []App
	procs                  []Proc
	stubborn, tray, denied map[string]bool
	launched, urls, asked  []string
	killed                 []string
}

func (f *fakeDesk) Apps(context.Context) ([]App, error)   { return f.apps, nil }
func (f *fakeDesk) Procs(context.Context) ([]Proc, error) { return append([]Proc{}, f.procs...), nil }
func (f *fakeDesk) Label(exe string) string {
	return map[string]string{`C:\chrome.exe`: "Google Chrome", `C:\Code.exe`: "Visual Studio Code"}[exe]
}
func (f *fakeDesk) remove(pid int32) {
	for i, p := range f.procs {
		if p.PID == pid {
			f.procs = append(f.procs[:i], f.procs[i+1:]...)
			return
		}
	}
}
func (f *fakeDesk) AskClose(p Proc) error {
	n := baseName(p.Name)
	f.asked = append(f.asked, n)
	switch {
	case f.denied[n]:
		return errors.New("access denied")
	case f.stubborn[n]:
	case f.tray[n]:
		for i := range f.procs {
			if f.procs[i].PID == p.PID {
				f.procs[i].Windowed = false
			}
		}
	default:
		f.remove(p.PID)
	}
	return nil
}
func (f *fakeDesk) Kill(p Proc) error {
	f.killed = append(f.killed, baseName(p.Name))
	f.remove(p.PID)
	return nil
}
func (f *fakeDesk) Launch(id string) error { f.launched = append(f.launched, id); return nil }
func (f *fakeDesk) LaunchFile(exe string) error {
	f.launched = append(f.launched, exe)
	return nil
}
func (f *fakeDesk) OpenURL(u string) error { f.urls = append(f.urls, u); return nil }

func testModule(t *testing.T, d desktop) (*Module, func(method, path, body string) *httptest.ResponseRecorder) {
	t.Helper()
	m := newModule(filepath.Join(t.TempDir(), "modes.json"), d)
	m.grace, m.poll = 20*time.Millisecond, time.Millisecond
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	return m, func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		return w
	}
}

func TestApplyClosesGentlyAndOpens(t *testing.T) {
	d := &fakeDesk{
		procs: []Proc{
			{PID: 1, Name: "chrome.exe", Exe: `C:\chrome.exe`, Windowed: true},
			{PID: 2, Name: "WINWORD.EXE", Windowed: true},
			{PID: 3, Name: "Discord.exe", Windowed: true},
			{PID: 4, Name: "slack.exe"},
			{PID: 5, Name: "admin.exe", Windowed: true},
			{PID: 6, Name: "Code.exe", Exe: `C:\Code.exe`, Windowed: true},
			{PID: 7, Name: "steam.exe"},
		},
		stubborn: map[string]bool{"winword": true, "steam": true}, tray: map[string]bool{"discord": true}, denied: map[string]bool{"admin": true},
	}
	m, _ := testModule(t, d)
	res, err := m.apply(context.Background(), Mode{
		Open:  []Item{{Kind: "app", ID: "Microsoft.VisualStudioCode", Name: "Visual Studio Code"}, {Kind: "app", ID: "Spotify", Name: "Spotify"}, {Kind: "site", ID: "https://netflix.com", Name: "netflix.com"}},
		Close: []Program{{"chrome", "Google Chrome"}, {"winword", "Word"}, {"discord", "Discord"}, {"slack", "Slack"}, {"admin", "Admin"}, {"absent", "Absent"}, {"steam", "Steam"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	want := []Result{{"Visual Studio Code", "already"}, {"Spotify", "opened"}, {"netflix.com", "opened"},
		{"Google Chrome", "closed"}, {"Word", "waiting"}, {"Discord", "closed"}, {"Slack", "closed"}, {"Admin", "refused"}, {"Steam", "waiting"}}
	if !reflect.DeepEqual(res, want) {
		t.Errorf("results\n got %v\nwant %v", res, want)
	}
	// Word a un travail en cours, admin refuse, Steam se ferme seul : jamais forcés.
	if !reflect.DeepEqual(d.killed, []string{"slack", "discord"}) {
		t.Errorf("killed = %v", d.killed)
	}
	if !reflect.DeepEqual(d.launched, []string{"Spotify"}) || len(d.urls) != 1 {
		t.Errorf("launched = %v, urls = %v", d.launched, d.urls)
	}
}

func TestSaveChecksEverything(t *testing.T) {
	d := &fakeDesk{apps: []App{{"Steam.AppID", "Steam"}, {`{GUID}\Google\chrome.exe`, "Google Chrome"}}}
	m, do := testModule(t, d)
	bad := map[string]string{
		"app outside the start menu": `{"open":[{"kind":"app","id":"C:\\evil.exe","name":"x"}]}`,
		"non-web link":               `{"open":[{"kind":"site","id":"file:///C:/x.exe"}]}`,
		"windows itself":             `{"close":[{"name":"explorer.exe"}]}`,
		"hune itself":                `{"close":[{"name":"Hune"}]}`,
		"opened and closed":          `{"open":[{"kind":"app","id":"{GUID}\\Google\\chrome.exe"}],"close":[{"name":"chrome"}]}`,
	}
	for name, body := range bad {
		if w := do("PUT", "/api/modes/game", body); w.Code != http.StatusBadRequest {
			t.Errorf("%s: %d %s", name, w.Code, w.Body)
		}
	}
	if w := do("POST", "/api/modes/game/run", ""); w.Code != http.StatusBadRequest {
		t.Errorf("empty mode must not run: %d", w.Code)
	}
	if w := do("PUT", "/api/modes/nope", `{}`); w.Code != http.StatusNotFound {
		t.Errorf("unknown mode: %d", w.Code)
	}
	if w := do("PUT", "/api/modes/game", `{"open":[{"kind":"app","id":"Steam.AppID","name":"faux nom"},{"kind":"site","id":"www.twitch.tv"}],"close":[{"name":"Slack.exe","label":"Slack"}]}`); w.Code != 200 {
		t.Fatalf("save: %d %s", w.Code, w.Body)
	}
	if w := do("POST", "/api/modes/game/run", ""); w.Code != 200 {
		t.Fatalf("run: %d %s", w.Code, w.Body)
	}

	// Relu depuis le disque, avec le vrai nom de l'appli et la date du dernier lancement.
	ov := newModule(m.path, d).Overview()
	g := ov.Modes[0]
	if !g.Configured || g.Open[0].Name != "Steam" || g.Open[1] != (Item{"site", "https://www.twitch.tv", "twitch.tv"}) || g.Close[0] != (Program{"slack", "Slack"}) {
		t.Errorf("reloaded: %+v", g)
	}
	if ov.Last == nil || ov.Last.Mode != "game" || ov.Modes[1].Configured {
		t.Errorf("overview: %+v", ov)
	}
}

func TestChoices(t *testing.T) {
	d := &fakeDesk{
		apps: []App{{"s", "Steam"}, {"u", "Uninstall Steam"}, {"d", "Discord"}, {"https://x", "Aide"}, {`C:\7-zip.chm`, "7-Zip Help"}, {"c", "Visual Studio Code"}, {"h", "Hune"}},
		procs: []Proc{{PID: 1, Name: "svchost.exe"}, {PID: 2, Name: "zed.exe"}, {PID: 3, Name: "chrome.exe", Exe: `C:\chrome.exe`}, {PID: 4, Name: "chrome.exe", Exe: `C:\chrome.exe`, Windowed: true},
			{PID: 5, Name: "steam.exe"}, {PID: 6, Name: "OUTLOOK.EXE", Windowed: true}},
	}
	_, do := testModule(t, d)
	var c Choices
	if err := json.Unmarshal(do("GET", "/api/modes/choices", "").Body.Bytes(), &c); err != nil {
		t.Fatal(err)
	}
	if want := []App{{"d", "Discord"}, {"s", "Steam"}, {"c", "Visual Studio Code"}}; !reflect.DeepEqual(c.Apps, want) {
		t.Errorf("apps = %v", c.Apps)
	}
	var names []string
	for _, r := range c.Running {
		names = append(names, r.Label)
	}
	if want := []string{"Google Chrome", "OUTLOOK", "Steam", "Zed"}; !reflect.DeepEqual(names, want) {
		t.Errorf("running = %v", names)
	}
	game, work := c.Suggestions["game"], c.Suggestions["work"]
	if len(game.Open) != 2 || len(game.Close) != 1 || game.Close[0].Name != "outlook" {
		t.Errorf("game = %+v", game)
	}
	if len(work.Open) != 1 || len(work.Close) != 1 || work.Close[0].Name != "steam" {
		t.Errorf("work = %+v", work)
	}
}

// slowDesk imite un PC lent : chaque lecture du menu Démarrer attend un feu vert.
type slowDesk struct {
	fakeDesk
	reads  atomic.Int32
	answer chan error
}

func (s *slowDesk) Apps(context.Context) ([]App, error) {
	s.reads.Add(1)
	err := <-s.answer
	return s.apps, err
}

func TestSlowStartMenu(t *testing.T) {
	d := &slowDesk{fakeDesk: fakeDesk{apps: []App{{"s", "Steam"}}}, answer: make(chan error)}
	m, _ := testModule(t, d)

	// La page se ferme avant la réponse : la lecture continue, et sert au prochain essai.
	gone, leave := context.WithCancel(context.Background())
	leave()
	if _, err := m.listApps(gone); !errors.Is(err, context.Canceled) {
		t.Fatalf("closed page: %v", err)
	}
	type answer struct {
		apps []App
		err  error
	}
	got := make(chan answer)
	ask := func() { apps, err := m.listApps(context.Background()); got <- answer{apps, err} }
	go ask()
	go ask()
	time.Sleep(20 * time.Millisecond) // les deux attendent la même lecture
	d.answer <- nil
	for range 2 {
		if a := <-got; a.err != nil || len(a.apps) != 1 {
			t.Fatalf("shared read: %+v", a)
		}
	}
	if n := d.reads.Load(); n != 1 {
		t.Errorf("%d reads, want 1", n)
	}

	// Liste ancienne : donnée tout de suite, relue derrière ; un échec ne l'efface pas.
	m.appsMu.Lock()
	m.appsAt = time.Now().Add(-time.Hour)
	m.appsMu.Unlock()
	if apps, err := m.listApps(context.Background()); err != nil || len(apps) != 1 {
		t.Fatalf("stale list: %v %v", apps, err)
	}
	d.answer <- errors.New("Windows occupé")
	if apps, err := m.listApps(context.Background()); err != nil || len(apps) != 1 {
		t.Errorf("after a failure: %v %v", apps, err)
	}
}

func TestStartMenuFailureIsRetried(t *testing.T) {
	d := &slowDesk{answer: make(chan error, 2)}
	m, do := testModule(t, d)
	d.answer <- errors.New("Windows occupé")
	if w := do("GET", "/api/modes/choices", ""); w.Code != http.StatusBadGateway {
		t.Errorf("failure: %d", w.Code)
	}
	d.answer <- nil // réponse vide : Windows n'est pas prêt
	if _, err := m.listApps(context.Background()); err == nil {
		t.Error("an empty start menu must not be kept")
	}
	d.apps = []App{{"s", "Steam"}}
	d.answer <- nil
	if w := do("GET", "/api/modes/choices", ""); w.Code != http.StatusOK {
		t.Errorf("next try: %d %s", w.Code, w.Body)
	}
}

func TestSameApp(t *testing.T) {
	cases := []struct {
		id, name, proc, label string
		want                  bool
	}{
		{`{6D809377}\Steam\steam.exe`, "Steam", "steam", "", true},
		{"Microsoft.Office.WINWORD.EXE.15", "Word", "winword", "Microsoft Word", true},
		{"Microsoft.VisualStudioCode", "Visual Studio Code", "code", "Visual Studio Code", true},
		{"com.squirrel.Discord.Discord", "Discord", "discord", "", true},
		{"Chrome", "Google Chrome", "msedge", "Microsoft Edge", false},
	}
	for _, c := range cases {
		if got := sameApp(Item{ID: c.id, Name: c.name}, Program{c.proc, c.label}); got != c.want {
			t.Errorf("%s / %s = %v", c.name, c.proc, got)
		}
	}
}

func TestWithoutTreeSparesHuneWindow(t *testing.T) {
	procs := []Proc{{PID: 12, Parent: 11}, {PID: 11, Parent: 10}, {PID: 10, Parent: 1}, {PID: 20, Parent: 1}}
	if got := withoutTree(procs, map[int32]bool{10: true}); len(got) != 1 || got[0].PID != 20 {
		t.Errorf("got %v", got)
	}
}

func TestUnavailableWithoutDesktop(t *testing.T) {
	_, do := testModule(t, nil)
	if w := do("GET", "/api/modes", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"available":false`) {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	if w := do("POST", "/api/modes/game/run", ""); w.Code != http.StatusNotImplemented {
		t.Errorf("run: %d", w.Code)
	}
}

func TestOnceActsWithoutSaving(t *testing.T) {
	d := &fakeDesk{
		apps:  []App{{"Spotify.App", "Spotify"}},
		procs: []Proc{{PID: 1, Name: "chrome.exe", Windowed: true}, {PID: 2, Name: "obs64.exe", Windowed: true}},
	}
	m, do := testModule(t, d)
	w := do("POST", "/api/modes/once", `{"open":[{"kind":"app","id":"Spotify.App","name":"x"}],"close":[{"name":"chrome.exe","label":"Google Chrome"},{"name":"obs64.exe","label":"OBS"}]}`)
	if want := `{"results":[{"name":"Spotify","action":"opened"},{"name":"Google Chrome","action":"closed"},{"name":"OBS","action":"spared"}]}`; w.Code != 200 || strings.TrimSpace(w.Body.String()) != want {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	if !reflect.DeepEqual(d.asked, []string{"chrome"}) || len(d.killed) != 0 {
		t.Errorf("asked = %v, killed = %v", d.asked, d.killed)
	}
	if w := do("POST", "/api/modes/once", `{"open":[{"kind":"app","id":"C:\\evil.exe","name":"x"}]}`); w.Code != http.StatusBadRequest {
		t.Errorf("app outside the start menu: %d", w.Code)
	}
	if ov := m.Overview(); ov.Last != nil || ov.Modes[0].Configured {
		t.Errorf("nothing must be saved: %+v", ov)
	}
}
