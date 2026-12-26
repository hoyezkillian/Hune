package live

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func samples(start time.Time, n int, f func(i int, s *Sample)) []Sample {
	out := make([]Sample, n)
	for i := range out {
		out[i] = Sample{T: start.Add(time.Duration(i) * 5 * time.Second), CPU: 40, Viewers: 10, Total: i * 300, RenderTotal: i * 300, EncodeTotal: i * 300}
		if f != nil {
			f(i, &out[i])
		}
	}
	return out
}

var t0 = time.Date(2026, 12, 10, 20, 0, 0, 0, time.UTC)

func TestCleanLive(t *testing.T) {
	r := BuildReport("a", "Malenia", "ELDEN RING", samples(t0, 721, nil), true) // 1 h
	if r.Minutes != 60 || r.DroppedPct != 0 || r.Level != "ok" || !strings.HasPrefix(r.Verdict, "Live propre") {
		t.Fatalf("%+v", r)
	}
	if len(r.Samples) < 60 || len(r.Samples) > 62 {
		t.Fatalf("une mesure par minute attendue : %d", len(r.Samples))
	}
}

func TestReportFindsNetworkDropsWithViewers(t *testing.T) {
	s := samples(t0, 721, func(i int, s *Sample) {
		// à partir de la 30e minute, 10 % des images perdues pendant 1 minute
		lost := 0
		if i > 360 {
			lost = min(i-360, 12) * 30
		}
		s.Dropped = lost
		if i >= 360 && i < 372 {
			s.Viewers = 37
		}
		if i == 600 {
			s.Viewers = 52
		}
	})
	r := BuildReport("b", "", "", s, true)
	if r.Level == "ok" || !strings.Contains(r.Verdict, "connexion") {
		t.Fatalf("verdict : %s (%s)", r.Verdict, r.Level)
	}
	var net, peak *Moment
	for i := range r.Moments {
		switch r.Moments[i].Kind {
		case "network":
			net = &r.Moments[i]
		case "peak":
			peak = &r.Moments[i]
		}
	}
	if net == nil || net.Offset != 30 || net.Viewers != 37 {
		t.Fatalf("moment réseau : %+v", r.Moments)
	}
	if peak == nil || peak.Viewers != 52 || r.PeakViewers != 52 {
		t.Fatalf("pic : %+v", r.Moments)
	}
	if !strings.Contains(RecapText(r), "à 30 min : Connexion") {
		t.Fatalf("récap Discord : %s", RecapText(r))
	}
}

// Une minute difficile sur un long live : le bilan ne doit pas crier au loup avec « 0,1 % ».
func TestReportStaysCalmAfterAShortDrop(t *testing.T) {
	s := samples(t0, 1441, func(i int, s *Sample) {
		if i > 360 {
			s.Dropped = min(i-360, 12) * 30
		}
	})
	r := BuildReport("d", "", "", s, true)
	if r.DroppedPct >= 1 || r.Level != "warning" || !strings.HasPrefix(r.Verdict, "Courte coupure") || strings.Contains(r.Verdict, "0.") {
		t.Fatalf("%v %s (%s)", r.DroppedPct, r.Verdict, r.Level)
	}
}

func TestReportSurvivesOBSRestart(t *testing.T) {
	s := samples(t0, 240, func(i int, s *Sample) {
		if i >= 120 { // OBS relancé : compteurs à zéro
			s.Total, s.Dropped = (i-120)*300, 0
		}
	})
	if r := BuildReport("c", "", "", s, true); r.DroppedPct != 0 {
		t.Fatalf("la remise à zéro ne doit pas compter comme des pertes : %v", r.DroppedPct)
	}
}

func TestProposeSkipsSystemStreamToolsAndGame(t *testing.T) {
	h := Propose([]ProcInfo{
		{Name: "chrome.exe", Count: 23, CPUPercent: 6, RAMMB: 2100},
		{Name: "svchost.exe", CPUPercent: 9},
		{Name: "obs64.exe", CPUPercent: 12},
		{Name: "eldenring.exe", CPUPercent: 30},
		{Name: "Discord.exe", RAMMB: 900},
		{Name: "notepad.exe", CPUPercent: 0.1, RAMMB: 20},
		{Name: "chrome.exe", CPUPercent: 6}, // présent dans les deux classements
	}, []string{"eldenring.exe"})
	if len(h) != 2 || h[0].Name != "chrome.exe" || !h[0].Checked || h[1].Name != "Discord.exe" || h[1].Checked {
		t.Fatalf("%+v", h)
	}
	if _, err := Close(context.Background(), []string{"explorer.exe"}); err == nil {
		t.Fatal("explorer ne doit jamais être fermé")
	}
}

func TestAnnounceMessage(t *testing.T) {
	got := AnnounceMessage("", "keywoz", "Malenia no hit", "ELDEN RING")
	if got != "🔴 **keywoz** est en live : Malenia no hit\n🎮 ELDEN RING\nhttps://www.twitch.tv/keywoz" {
		t.Fatal(got)
	}
}

// Faux OBS : vérifie le mot de passe et répond aux requêtes.
func fakeOBS(t *testing.T, password string, streaming *bool) *httptest.Server {
	cam := false // caméra virtuelle
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, &websocket.AcceptOptions{Subprotocols: []string{"obswebsocket.json"}})
		if err != nil {
			return
		}
		defer c.CloseNow()
		ctx := r.Context()
		send := func(op int, d any) { _ = writeOp(ctx, c, op, d) }
		hello := map[string]any{"obsWebSocketVersion": "5.5.0", "rpcVersion": 1}
		if password != "" {
			hello["authentication"] = map[string]string{"challenge": "chal", "salt": "salt"}
		}
		send(0, hello)
		var id struct {
			Auth string `json:"authentication"`
		}
		if readOp(ctx, c, 1, &id) != nil {
			return
		}
		if password != "" && id.Auth != AuthString(password, "salt", "chal") {
			c.Close(4009, "auth failed")
			return
		}
		send(2, map[string]any{"negotiatedRpcVersion": 1})
		for {
			var req struct {
				Type string `json:"requestType"`
				ID   string `json:"requestId"`
			}
			if readOp(ctx, c, 6, &req) != nil {
				return
			}
			data := map[string]any{}
			switch req.Type {
			case "GetStreamStatus":
				data = map[string]any{"outputActive": *streaming, "outputDuration": 60000, "outputBytes": 45_000_000, "outputSkippedFrames": 3, "outputTotalFrames": 3600}
			case "GetStats":
				data = map[string]any{"cpuUsage": 7.5, "activeFps": 60, "renderSkippedFrames": 0, "renderTotalFrames": 3600}
			case "StartStream":
				*streaming = true
			case "GetVirtualCamStatus":
				data = map[string]any{"outputActive": cam}
			case "StartVirtualCam", "StopVirtualCam":
				cam = req.Type == "StartVirtualCam"
			}
			send(7, map[string]any{"requestType": req.Type, "requestId": req.ID, "requestStatus": map[string]any{"result": true, "code": 100}, "responseData": data})
		}
	}))
}

func TestOBSClient(t *testing.T) {
	streaming := false
	srv := fakeOBS(t, "secret", &streaming)
	defer srv.Close()
	addr := strings.TrimPrefix(srv.URL, "http://")

	if _, err := NewOBS(addr, "wrong").Stats(t.Context()); err != ErrOBSPassword {
		t.Fatalf("mauvais mot de passe : %v", err)
	}
	o := NewOBS(addr, "secret")
	defer o.Close()
	if err := o.Request(t.Context(), "StartStream", nil, nil); err != nil {
		t.Fatal(err)
	}
	st, err := o.Stats(t.Context())
	if err != nil || !st.Streaming || st.DroppedFrames != 3 || st.FPS != 60 || st.CPU != 7.5 {
		t.Fatalf("%+v %v", st, err)
	}
}

type fakeTwitch struct {
	live    bool
	viewers int
	set     string
}

func (f *fakeTwitch) LiveNow() (bool, string, string, int) {
	return f.live, "Malenia", "ELDEN RING", f.viewers
}
func (f *fakeTwitch) ChannelInfo() (string, string, string, bool) {
	return "keywoz", "Malenia", "ELDEN RING", true
}
func (f *fakeTwitch) SetChannel(_ context.Context, title, _ string) error { f.set = title; return nil }
func (f *fakeTwitch) Wake()                                               {}

func TestLiveIsFollowedFromOBSAndReportedAtTheEnd(t *testing.T) {
	streaming := false
	srv := fakeOBS(t, "", &streaming)
	defer srv.Close()
	tw := &fakeTwitch{viewers: 12}
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{
		Procs:   func() []ProcInfo { return nil },
		Metrics: func() (float64, float64) { return 35, 50 },
		Game:    func(context.Context) *Game { return nil },
		Risk:    func() string { return "low" },
		Twitch:  tw,
	})
	m.s.OBSAddr = strings.TrimPrefix(srv.URL, "http://")
	m.obs.Configure(m.s.OBSAddr, "")
	defer m.obs.Close()

	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("POST", "/api/live/start", strings.NewReader(`{"title":"Malenia no hit","startObs":true}`)))
	if rec.Code != 200 || !streaming || tw.set != "Malenia no hit" {
		t.Fatalf("lancement : %d %s", rec.Code, rec.Body)
	}
	var starts []string
	m.OnStart = func(channel, title, game string) { starts = append(starts, channel+"/"+title+"/"+game) }
	m.step(t.Context(), 0)
	if len(starts) != 0 { // OBS vient de partir : Twitch ne montre encore rien
		t.Fatalf("prévenu trop tôt : %v", starts)
	}
	tw.live = true
	for i := 0; i < 15; i++ {
		m.step(t.Context(), i)
	}
	if len(starts) != 1 || starts[0] != "keywoz/Malenia/ELDEN RING" {
		t.Fatalf("un seul avis de début par live : %v", starts)
	}
	tw.live = false
	ov := m.Overview(t.Context())
	if !ov.Active || ov.Source != "obs" || ov.Now == nil || ov.Now.Viewers != 12 || !ov.OBS.Connected {
		b, _ := json.Marshal(ov)
		t.Fatalf("pendant le live : %s", b)
	}
	streaming = false
	m.step(t.Context(), 16)
	ov = m.Overview(t.Context())
	if ov.Active || len(ov.Reports) != 1 || ov.Reports[0].Title != "Malenia" || !ov.Reports[0].HasOBS {
		t.Fatalf("après le live : %+v", ov.Reports)
	}
	// le rapport est gardé sur le disque
	if m2 := New(m.path, m.deps); len(m2.reports) != 1 {
		t.Fatal("rapport non enregistré")
	}
}

// « Enregistrer » change le titre sur Twitch sans toucher à OBS ni lancer de live.
func TestSaveChannelWithoutGoingLive(t *testing.T) {
	tw := &fakeTwitch{}
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{
		Procs:   func() []ProcInfo { return nil },
		Metrics: func() (float64, float64) { return 0, 0 },
		Game:    func(context.Context) *Game { return nil },
		Risk:    func() string { return "low" },
		Twitch:  tw,
	})
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("POST", "/api/live/channel", strings.NewReader(`{"title":"live terraria"}`)))
	if rec.Code != http.StatusNoContent || tw.set != "live terraria" {
		t.Fatalf("enregistrement : %d %s (titre %q)", rec.Code, rec.Body, tw.set)
	}
	if m.Overview(t.Context()).Active {
		t.Fatal("le live ne doit pas démarrer")
	}
}

// Une gêne qui dure ne donne qu'un moment ; les plus graves et le pic restent toujours.
func TestReportMomentsStayReadable(t *testing.T) {
	s := samples(t0, 721, func(i int, s *Sample) {
		if m := i / 12; m >= 5 && m < 25 { // 20 minutes d'affilée
			s.CPU = 95
		}
		s.Dropped = max(0, i-660) * 100 // à la fin, une vraie coupure
	})
	r := BuildReport("e", "", "", s, true)
	kinds := map[string]int{}
	for _, m := range r.Moments {
		kinds[m.Kind]++
	}
	if kinds["cpu"] != 1 || kinds["network"] != 1 || kinds["peak"] != 1 {
		t.Fatalf("%v : %+v", kinds, r.Moments)
	}

	s = samples(t0, 1441, func(i int, s *Sample) {
		if (i/12)%5 == 0 { // une minute sur cinq
			s.CPU = 95
		}
		s.Dropped = max(0, i-1400) * 100
	})
	r = BuildReport("f", "", "", s, true)
	critical := 0
	for _, m := range r.Moments {
		if m.Level == "critical" {
			critical++
		}
	}
	if len(r.Moments) != maxMoments || critical == 0 {
		t.Fatalf("%d moments, %d graves", len(r.Moments), critical)
	}
}

// Hune relancé en plein live : le live a déjà été annoncé, il ne l'est pas deux fois.
func TestLiveSinceSeesTheRealStart(t *testing.T) {
	m := planModule(filepath.Join(t.TempDir(), "live.json"))
	now := time.Now().UTC()
	twitch := now.Add(-time.Hour)
	m.deps.LiveSince = func() time.Time { return twitch }
	if got := m.liveSince(now, nil, true, now); !got.Equal(twitch) {
		t.Fatalf("d'après Twitch : %v", got)
	}
	if got := m.liveSince(now, &OBSStats{Streaming: true, DurationMs: 2 * 3600_000}, true, now); !got.Equal(now.Add(-2 * time.Hour)) {
		t.Fatalf("d'après OBS : %v", got)
	}
	if got := m.liveSince(now, nil, false, now); !got.Equal(now) {
		t.Fatalf("sans rien d'autre : %v", got)
	}
}
