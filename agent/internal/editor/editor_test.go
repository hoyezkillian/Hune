package editor

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestValidate(t *testing.T) {
	ok := ExportPlan{Segments: []Segment{{10, 20}, {5, 6}}, VideoVolume: 1}
	if err := ok.Validate(); err != nil {
		t.Fatal(err)
	}
	if ok.Duration() != 11 {
		t.Errorf("durée %v", ok.Duration())
	}
	for _, bad := range []ExportPlan{
		{VideoVolume: 1},
		{Segments: []Segment{{20, 10}}, VideoVolume: 1},
		{Segments: []Segment{{-1, 10}}, VideoVolume: 1},
		{Segments: []Segment{{0, 10}}, VideoVolume: 5},
	} {
		if bad.Validate() == nil {
			t.Errorf("%+v devrait être refusé", bad)
		}
	}
}

func TestArgs(t *testing.T) {
	p := ExportPlan{Source: "in.mp4", Segments: []Segment{{1, 2.5}, {10, 12}}, VideoVolume: 1, Music: &Music{Path: "m.mp3", Volume: 0.3}, Output: "out.mp4"}
	a := strings.Join(p.Args(), " ")
	for _, want := range []string{"-ss 1.000 -t 1.500 -i in.mp4", "-ss 10.000 -t 2.000 -i in.mp4", "-stream_loop -1 -i m.mp3",
		"concat=n=2:v=1:a=1", "[2:a:0]volume=0.300[music]", "-map [v] -map [mix]", "out.mp4"} {
		if !strings.Contains(a, want) {
			t.Errorf("il manque %q dans %s", want, a)
		}
	}
	p.Music = nil
	if a := strings.Join(p.Args(), " "); !strings.Contains(a, "-map [voice]") || strings.Contains(a, "amix") {
		t.Errorf("sans musique : %s", a)
	}
}

func TestProgress(t *testing.T) {
	if s, ok := ffmpegProgress("out_time_us=12500000"); !ok || s != 12.5 {
		t.Errorf("ffmpeg %v %v", s, ok)
	}
	if _, ok := ffmpegProgress("frame=12"); ok {
		t.Error("ligne sans temps")
	}
	if p, ok := ytdlpProgress("[download]  42.5% of ~   3.10GiB at    9.00MiB/s ETA 05:12 (frag 120/300)"); !ok || p != 0.425 {
		t.Errorf("yt-dlp %v %v", p, ok)
	}
	if _, ok := ytdlpProgress("[twitch:vod] 123: Downloading stream metadata GraphQL"); ok {
		t.Error("ligne sans pourcentage")
	}
}

func TestDownloadQuality(t *testing.T) {
	format := func(args []string) string {
		for i, a := range args {
			if a == "-f" {
				return args[i+1]
			}
		}
		return ""
	}
	if f := format(ytdlpArgs("1", "d", "", "720")); f != "best[height<=720]/best" {
		t.Errorf("720p : %q", f)
	}
	if f := format(ytdlpArgs("1", "d", "", "")); f != "best" {
		t.Errorf("par défaut : %q", f)
	}
	if ValidQuality("4k; rm") || !ValidQuality("480") || !ValidQuality("") {
		t.Error("liste des qualités")
	}
}

func TestFindSum(t *testing.T) {
	sums := strings.Repeat("a", 64) + "  yt-dlp.exe\n" + strings.Repeat("b", 64) + "  yt-dlp_linux\n"
	if s, err := findSum(strings.NewReader(sums), "yt-dlp_linux"); err != nil || s != strings.Repeat("b", 64) {
		t.Errorf("%q %v", s, err)
	}
	if _, err := findSum(strings.NewReader(sums), "autre"); err == nil {
		t.Error("nom absent")
	}
}

func newTestModule(t *testing.T) (*Module, string) {
	dir := t.TempDir()
	m := New(filepath.Join(dir, "editor.json"), func(context.Context) []Vod {
		return []Vod{{ID: "111", Title: "Malenia"}, {ID: "222", Title: "Terraria"}}
	})
	for _, d := range []string{"rec", "music", "out"} {
		os.MkdirAll(filepath.Join(dir, d), 0o700)
	}
	if err := m.save(Settings{RecordingsDir: filepath.Join(dir, "rec"), MusicDir: filepath.Join(dir, "music"), OutputDir: filepath.Join(dir, "out")}); err != nil {
		t.Fatal(err)
	}
	return m, dir
}

func TestResolveStaysInFolders(t *testing.T) {
	m, dir := newTestModule(t)
	os.WriteFile(filepath.Join(dir, "rec", "partie.mkv"), []byte("x"), 0o600)
	os.WriteFile(filepath.Join(dir, "editor.json.mp4"), []byte("x"), 0o600)
	if _, err := m.resolve("rec/partie.mkv"); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"rec/../editor.json.mp4", "rec/..", "rec/", "music/partie.mkv", "etc/passwd", "rec/sub\\x.mp4", "rec/notes.txt"} {
		if _, err := m.resolve(bad); err == nil {
			t.Errorf("%q devrait être refusé", bad)
		}
	}
}

func TestOverviewMatchesDownloadedVods(t *testing.T) {
	m, dir := newTestModule(t)
	os.MkdirAll(m.vodDir, 0o700)
	os.WriteFile(filepath.Join(m.vodDir, "222.mp4"), []byte("x"), 0o600)
	os.WriteFile(filepath.Join(dir, "music", "theme.mp3"), []byte("x"), 0o600)
	ov := m.Overview(t.Context())
	if len(ov.Vods) != 2 || ov.Vods[0].Media != nil || ov.Vods[1].Media == nil || ov.Vods[1].Media.ID != "vod/222.mp4" {
		t.Fatalf("vods : %+v", ov.Vods)
	}
	if len(ov.Music) != 1 || ov.Music[0].ID != "music/theme.mp3" {
		t.Fatalf("musique : %+v", ov.Music)
	}
}

func TestOutputName(t *testing.T) {
	dir := t.TempDir()
	if n, _ := outputName(dir, `Best of: Malenia / partie 1?`); n != "Best of- Malenia - partie 1-.mp4" {
		t.Errorf("nom %q", n)
	}
	os.WriteFile(filepath.Join(dir, "clip.mp4"), nil, 0o600)
	if n, _ := outputName(dir, "clip"); n != "clip (2).mp4" {
		t.Errorf("nom %q", n)
	}
	if n, _ := outputName(dir, "clip"); n != "clip (3).mp4" { // le (2) est déjà pris par un export en cours
		t.Errorf("nom %q", n)
	}
	for _, bad := range []string{"nul", "COM1.test"} {
		if n, _ := outputName(dir, bad); !strings.HasPrefix(n, "montage-") {
			t.Errorf("%s : nom %q", bad, n)
		}
	}
	if n, _ := outputName(dir, strings.Repeat("a", 79)+". fin"); n != strings.Repeat("a", 79)+".mp4" {
		t.Errorf("nom %q", n)
	}
	if n, _ := outputName(dir, " .. "); !strings.HasPrefix(n, "montage-") {
		t.Errorf("nom %q", n)
	}
}

// Le ticket de lecture sert le fichier (avec les requêtes partielles), et rien d'autre.
func TestPlayTicket(t *testing.T) {
	m, dir := newTestModule(t)
	os.WriteFile(filepath.Join(dir, "rec", "a.mp4"), []byte("0123456789"), 0o600)
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("POST", "/api/editor/play", strings.NewReader(`{"id":"rec/a.mp4"}`)))
	var out struct{ URL string }
	json.Unmarshal(rec.Body.Bytes(), &out)
	req := httptest.NewRequest("GET", out.URL, nil)
	req.Header.Set("Range", "bytes=2-4")
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent || rec.Body.String() != "234" || rec.Header().Get("Content-Type") != "video/mp4" {
		t.Fatalf("lecture : %d %q", rec.Code, rec.Body)
	}
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/editor/stream/faux", nil))
	if rec.Code != http.StatusNotFound {
		t.Fatalf("ticket inventé : %d", rec.Code)
	}
}

func TestASS(t *testing.T) {
	p := ExportPlan{Segments: []Segment{{10, 20}, {30, 40}}, Texts: []Text{
		{Text: "Salut {chat}\nGG", Font: "bebas", Size: "l", Color: "#FFD400", Style: "outline", Pos: 8, Anim: "pop", Start: 18, End: 32},
		{Text: "twitch.tv/keywoz", Font: "poppins", Size: "s", Color: "#ffffff", Style: "box", Pos: 3, Anim: "none", Always: true},
	}}
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	a := p.ASS()
	for _, want := range []string{
		"Style: T0,Bebas Neue,92,&H0000D4FF,", ",1,6,0,8,", // contour, en haut au centre
		"Style: T1,Poppins,44,&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,-1,",           // fond, gras
		"Dialogue: 0,0:00:08.00,0:00:10.00,T0,", "Dialogue: 0,0:00:10.00,0:00:12.00,T0,", // coupé en deux par la coupe
		`Salut (chat)\NGG`, "Dialogue: 0,0:00:00.00,0:00:20.00,T1,,0,0,0,,{\\pos(1824,994)}twitch.tv/keywoz",
	} {
		if !strings.Contains(a, want) {
			t.Errorf("il manque %q dans\n%s", want, a)
		}
	}
	if !strings.Contains(strings.Join(p.Args(), " "), "subtitles=filename=hune.ass:fontsdir=fonts[v]") {
		t.Error("filtre des textes absent")
	}
	bad := p
	bad.Texts = []Text{{Text: "x", Font: "comic", Size: "m", Color: "#fff", Style: "plain", Pos: 5, Anim: "none", Always: true}}
	if bad.Validate() == nil {
		t.Error("police inconnue acceptée")
	}
	if (ExportPlan{Segments: p.Segments}).ASS() != "" {
		t.Error("sans texte, pas de fichier")
	}
	// Placement et taille libres : accroché par son centre (alignement 5) au point choisi.
	free := ExportPlan{Segments: p.Segments, Format: "vertical", Reframe: "center", Texts: []Text{
		{Text: "Ici", Font: "anton", Size: "m", Color: "#ffffff", Style: "plain", Pos: 2, Anim: "none", Always: true, At: &Point{0.25, 0.4}, Px: 150},
	}}
	if err := free.Validate(); err != nil {
		t.Fatal(err)
	}
	if a := free.ASS(); !strings.Contains(a, "Style: T0,Anton,150,") || !strings.Contains(a, ",5,96,96,86,1") || !strings.Contains(a, `{\pos(270,768)}Ici`) {
		t.Errorf("placement libre :\n%s", a)
	}
	free.Texts[0].Px = 900
	if free.Validate() == nil {
		t.Error("taille démesurée acceptée")
	}
}

func TestTransitions(t *testing.T) {
	p := ExportPlan{Source: "in.mp4", Segments: []Segment{{0, 4}, {10, 13}, {20, 25}}, VideoVolume: 1, Transition: "black", TransitionDur: 1, Output: "o.mp4"}
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	if d := p.Duration(); d != 10 { // 4 + 3 + 5 - 2 × 1
		t.Errorf("durée %v", d)
	}
	a := strings.Join(p.Args(), " ")
	for _, want := range []string{"[v0][v1]xfade=transition=fadeblack:duration=1.000:offset=3.000[xv1]", "[xv1][v2]xfade=transition=fadeblack:duration=1.000:offset=5.000[cut]",
		"[a0][a1]acrossfade=d=1.000[xa1]", "[xa1][a2]acrossfade=d=1.000[cat]"} {
		if !strings.Contains(a, want) {
			t.Errorf("il manque %q dans %s", want, a)
		}
	}
	p.Segments[1] = Segment{10, 11} // morceau d'1 s : la transition est raccourcie à 0,4 s
	if d := p.transitionDur(); d != 0.4 {
		t.Errorf("transition raccourcie : %v", d)
	}
	p.Transition = "spin"
	if p.Validate() == nil {
		t.Error("transition inconnue acceptée")
	}
}

func TestCaptions(t *testing.T) {
	// Sortie de whisper-cli -oj -ml 1 -sow : un mot par entrée, heures en millisecondes.
	raw := `{"transcription":[
		{"offsets":{"from":0,"to":400},"text":" Salut"},
		{"offsets":{"from":400,"to":500},"text":","},
		{"offsets":{"from":500,"to":900},"text":" le"},
		{"offsets":{"from":900,"to":1500},"text":" chat !"},
		{"offsets":{"from":1600,"to":1900},"text":" [Musique]"},
		{"offsets":{"from":2100,"to":2600},"text":" Malenia"},
		{"offsets":{"from":2600,"to":3200},"text":" tombe"}]}`
	words, err := parseWhisper([]byte(raw))
	if err != nil || len(words) != 5 || words[0].Text != "Salut," {
		t.Fatalf("mots : %+v %v", words, err)
	}
	// Deux morceaux de 2 s : 10-12 puis 50-52. « Malenia » (2,1 s du son) est dans le 2e.
	segs := []Segment{{10, 12}, {50, 52}}
	src, seg := toSource(words, segs)
	if src[0].Start != 10 || seg[3] != 1 || src[3].Start != 50.1 {
		t.Fatalf("placement : %+v %v", src, seg)
	}
	caps := groupLines(src, seg)
	if len(caps) != 2 || caps[0].Text != "Salut, le chat !" || caps[1].Text != "Malenia tombe" {
		t.Fatalf("lignes : %+v", caps)
	}
	st := &CaptionStyle{Font: "montserrat", Size: "l", Color: "#ffffff", Highlight: "#ffd400", Style: "outline", Pos: "bottom", Mode: "karaoke"}
	p := ExportPlan{Segments: segs, VideoVolume: 1, Captions: caps, CaptionStyle: st}
	if err := p.Validate(); err != nil {
		t.Fatal(err)
	}
	a := p.ASS()
	for _, want := range []string{"Style: CAP,Montserrat ExtraBold,92,", "Dialogue: 1,0:00:02.10,0:00:02.60,CAP,", `{\1c&H0000D4FF\fscx108\fscy108}Malenia{\r} tombe`} {
		if !strings.Contains(a, want) {
			t.Errorf("il manque %q dans\n%s", want, a)
		}
	}
	if fonts := p.usedFonts(); len(fonts) != 1 || fonts[0] != "Montserrat-ExtraBold.ttf" {
		t.Errorf("polices : %v", fonts)
	}
	st.Mode = "bad"
	if p.Validate() == nil {
		t.Error("mode inconnu accepté")
	}
}

// Montage complet avec le vrai ffmpeg, s'il est installé : deux morceaux + une musique.
func TestExportWithFFmpeg(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg absent")
	}
	m, dir := newTestModule(t)
	src := filepath.Join(dir, "rec", "partie.mp4")
	gen := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:duration=6",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-c:v", "libx264", "-c:a", "aac", "-shortest", src)
	if out, err := gen.CombinedOutput(); err != nil {
		t.Skipf("ffmpeg sans libx264 : %s", out)
	}
	music := filepath.Join(dir, "music", "theme.mp3")
	if out, err := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=660:duration=1", music).CombinedOutput(); err != nil {
		t.Skipf("pas d'encodeur mp3 : %s", out)
	}
	m.Fonts = os.DirFS("../../../web/public/fonts")
	texts := []Text{{Text: "GG à tous", Font: "montserrat", Size: "xl", Color: "#ffd400", Style: "outline", Pos: 5, Anim: "pop", Start: 1, End: 5}}
	j, err := m.export(ExportInput{Source: "rec/partie.mp4", Segments: []Segment{{1, 2.5}, {4, 5}}, VideoVolume: 1, Music: "music/theme.mp3", MusicVolume: 0.4, Texts: texts, Transition: "fade", TransDur: 0.5, FadeEdges: true, Name: "test"})
	if err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(60 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		m.mu.Lock()
		state, msg := j.State, j.Error
		m.mu.Unlock()
		if state == "error" {
			t.Fatal(msg)
		}
		if state == "done" {
			break
		}
	}
	out, err := exec.Command("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", filepath.Join(dir, "out", "test.mp4")).Output()
	if err != nil {
		t.Fatal(err)
	}
	var d float64
	json.Unmarshal([]byte(strings.TrimSpace(string(out))), &d)
	if d < 1.8 || d > 2.3 {
		t.Fatalf("durée du montage %v s, attendu 2 s (2,5 s moins 0,5 s de transition)", d)
	}
	if ov := m.Overview(t.Context()); !slices.ContainsFunc(ov.Exports, func(e Media) bool { return e.ID == "out/test.mp4" }) {
		t.Fatalf("export absent : %+v", ov.Exports)
	}
}

// Noms et adresses réels de la page Releases des builds de ffmpeg (relevés le 21 déc. 2026).
func TestFFmpegAssetChoice(t *testing.T) {
	base := "https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/"
	var rel release
	for _, n := range []string{"ffmpeg-master-latest-win64-gpl-shared.zip", "ffmpeg-master-latest-win64-gpl.zip", "ffmpeg-n8.1-latest-win64-lgpl-8.1.zip",
		"ffmpeg-n9.1-latest-win64-gpl-shared-9.1.zip", "ffmpeg-n9.1-latest-win64-gpl-9.1.zip", "ffmpeg-n9.1-latest-linux64-gpl-9.1.tar.xz"} {
		rel.Assets = append(rel.Assets, asset{Name: n, URL: base + n})
	}
	a, ok := rel.pick(ffmpegAssets...)
	if !ok || a.Name != "ffmpeg-n9.1-latest-win64-gpl-9.1.zip" || !ffmpegURL(a.URL) {
		t.Fatalf("choisi %q (%v)", a.Name, ok)
	}
	if ffmpegURL("https://github.com/someone/FFmpeg-Builds/releases/download/latest/x.zip") {
		t.Error("autre dépôt accepté")
	}
}

// VOD en streaming : un faux « Twitch » (liste HLS fabriquée par ffmpeg) sert à la fois
// à la lecture par l'agent (relais) et à l'export qui ne prend que les morceaux choisis.
func TestTwitchStreamPreviewAndExport(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg absent")
	}
	m, dir := newTestModule(t)
	hls := filepath.Join(dir, "hls", "720p60")
	os.MkdirAll(hls, 0o700)
	gen := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:duration=20",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=20", "-c:v", "libx264", "-g", "60", "-c:a", "aac", "-shortest",
		"-f", "hls", "-hls_time", "2", "-hls_list_size", "0", "-hls_segment_filename", filepath.Join(hls, "%d.ts"), filepath.Join(hls, "index-dvr.m3u8"))
	if out, err := gen.CombinedOutput(); err != nil {
		t.Skipf("ffmpeg sans libx264 : %s", out)
	}
	var served []string
	var mu sync.Mutex
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		served = append(served, r.URL.Path)
		mu.Unlock()
		http.FileServer(http.Dir(filepath.Join(dir, "hls"))).ServeHTTP(w, r)
	}))
	defer srv.Close()
	u := srv.URL + "/720p60/index-dvr.m3u8"
	m.streams["777|"+previewFormat] = stream{url: u, expires: time.Now().Add(time.Hour)}
	m.streams["777|"+exportFormat] = stream{url: u, expires: time.Now().Add(time.Hour)}

	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("POST", "/api/editor/play", strings.NewReader(`{"id":"twitch/777"}`)))
	var play struct {
		URL string
		HLS bool
	}
	json.Unmarshal(rec.Body.Bytes(), &play)
	if !play.HLS || !strings.HasSuffix(play.URL, "/index-dvr.m3u8") {
		t.Fatalf("lecture : %s", rec.Body)
	}
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", play.URL, nil))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "0.ts") || rec.Header().Get("Content-Type") != "application/vnd.apple.mpegurl" {
		t.Fatalf("liste relayée : %d %s", rec.Code, rec.Body)
	}
	seg := strings.TrimSuffix(play.URL, "index-dvr.m3u8") + "3.ts"
	rec = httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", seg, nil))
	if rec.Code != 200 || rec.Body.Len() == 0 {
		t.Fatalf("morceau relayé : %d", rec.Code)
	}
	for _, bad := range []string{"..%2Fsecret", ".hidden", "a%2Fb.ts"} {
		rec = httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("GET", strings.TrimSuffix(play.URL, "index-dvr.m3u8")+bad, nil))
		if rec.Code == 200 {
			t.Errorf("%q relayé", bad)
		}
	}

	mu.Lock()
	served = nil
	mu.Unlock()
	j, err := m.export(ExportInput{Source: "twitch/777", Segments: []Segment{{12.5, 15}}, VideoVolume: 1, Name: "extrait"})
	if err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(60 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		m.mu.Lock()
		state, msg := j.State, j.Error
		m.mu.Unlock()
		if state == "error" {
			t.Fatal(msg)
		}
		if state == "done" {
			break
		}
	}
	out, err := exec.Command("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", filepath.Join(dir, "out", "extrait.mp4")).Output()
	if err != nil {
		t.Fatal(err)
	}
	var d float64
	json.Unmarshal([]byte(strings.TrimSpace(string(out))), &d)
	if d < 2.3 || d > 2.8 {
		t.Fatalf("durée %v s, attendu 2,5 s", d)
	}
	// ffmpeg lit le début pour connaître le format, puis saute aux morceaux de 12-16 s :
	// ceux du milieu (4 s à 10 s) ne sont jamais téléchargés.
	mu.Lock()
	defer mu.Unlock()
	if !slices.Contains(served, "/720p60/6.ts") || slices.Contains(served, "/720p60/3.ts") || slices.Contains(served, "/720p60/4.ts") {
		t.Fatalf("morceaux demandés : %v", served)
	}
}

// Formats verticaux et voix isolée, avec le vrai ffmpeg : taille de l'image finale.
func TestFormatsWithFFmpeg(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg absent")
	}
	m, dir := newTestModule(t)
	m.Fonts = os.DirFS("../../../web/public/fonts")
	src := filepath.Join(dir, "rec", "jeu.mp4")
	// Une mire qui défile (pour que le cadrage auto ait du mouvement) et un son.
	gen := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=5",
		"-f", "lavfi", "-i", "sine=frequency=300:duration=5", "-c:v", "libx264", "-c:a", "aac", "-shortest", src)
	if out, err := gen.CombinedOutput(); err != nil {
		t.Skipf("ffmpeg sans libx264 : %s", out)
	}
	cam := &Rect{X: 0.7, Y: 0.65, W: 0.28, H: 0.32}
	texts := []Text{{Text: "Vertical", Font: "anton", Size: "l", Color: "#ffffff", Style: "outline", Pos: 8, Anim: "none", Always: true}}
	cases := []struct {
		format, reframe string
		w, h            int
	}{{"vertical", "center", 1080, 1920}, {"vertical", "blur", 1080, 1920}, {"vertical", "facecam", 1080, 1920}, {"vertical", "auto", 1080, 1920}, {"square", "blur", 1080, 1080},
		{"portrait", "manual", 1080, 1350}, {"landscape", "manual", 1920, 1080}}
	for _, c := range cases {
		name := c.format + "-" + c.reframe
		j, err := m.export(ExportInput{Source: "rec/jeu.mp4", Segments: []Segment{{0, 2}, {3, 4.5}}, VideoVolume: 1, Texts: texts,
			Format: c.format, Reframe: c.reframe, Cam: cam, Crop: &Rect{X: 0.2, Y: 0.1, W: 0.5, H: 0.7}, Voice: true, Name: name})
		if err != nil {
			t.Fatal(name, err)
		}
		for deadline := time.Now().Add(90 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
			m.mu.Lock()
			state, msg := j.State, j.Error
			m.mu.Unlock()
			if state == "error" {
				t.Fatal(name, msg)
			}
			if state == "done" {
				break
			}
		}
		out, err := exec.Command("ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", filepath.Join(dir, "out", name+".mp4")).Output()
		if err != nil {
			t.Fatal(name, err)
		}
		if got, want := strings.TrimSpace(string(out)), fmt.Sprintf("%d,%d", c.w, c.h); got != want {
			t.Errorf("%s : image %s, attendu %s", name, got, want)
		}
	}
}

func TestReframePath(t *testing.T) {
	// Un carré blanc qui va de gauche à droite : le cadre doit le suivre.
	var frames [][]byte
	for i := range 20 {
		fr := make([]byte, rfW*rfH)
		x0 := i * 4
		for y := 20; y < 34; y++ {
			for x := x0; x < x0+10 && x < rfW; x++ {
				fr[y*rfW+x] = 255
			}
		}
		frames = append(frames, fr)
	}
	targets := motionTargets(frames)
	if targets[2] > 0.3 || targets[18] < 0.6 {
		t.Fatalf("suivi : %v", targets)
	}
	path := smoothPath(targets, map[int]bool{0: true})
	for i := 1; i < len(path); i++ {
		if math.Abs(path[i]-path[i-1]) > 0.0501 {
			t.Fatalf("à-coup entre %d et %d : %v", i-1, i, path)
		}
	}
	p := ExportPlan{Segments: []Segment{{0, 5}}, Format: "vertical", Reframe: "auto"}
	cmds := p.reframeCmds(path)
	if !strings.HasPrefix(cmds, "0.000 crop@rf x (iw-ow)*") || strings.Count(cmds, "\n") != 20 {
		t.Fatalf("commandes : %s", cmds)
	}
}

// La croix oublie une tâche finie, jamais son fichier ; une tâche en cours reste dans la liste.
func TestForgetKeepsTheFile(t *testing.T) {
	m, _ := newTestModule(t)
	file := filepath.Join(t.TempDir(), "clip.mp4")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	m.jobs = []*Job{{ID: "run", State: "running"}, {ID: "ok", State: "done", Target: file}, {ID: "ko", State: "error"}}
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	for _, c := range []struct {
		id   string
		code int
	}{{"run", http.StatusConflict}, {"ok", http.StatusNoContent}, {"ok", http.StatusNoContent}, {"ko", http.StatusNoContent}} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("DELETE", "/api/editor/jobs/"+c.id, nil))
		if rec.Code != c.code {
			t.Errorf("%s : code %d, attendu %d", c.id, rec.Code, c.code)
		}
	}
	if len(m.jobs) != 1 || m.jobs[0].ID != "run" {
		t.Errorf("il devait rester la tâche en cours : %v", m.jobs)
	}
	if _, err := os.Stat(file); err != nil {
		t.Error("le fichier devait rester :", err)
	}
}

func wait(t *testing.T, m *Module, j *Job) {
	t.Helper()
	for deadline := time.Now().Add(90 * time.Second); time.Now().Before(deadline); time.Sleep(50 * time.Millisecond) {
		switch s := m.snapshot(j); s.State {
		case "error":
			t.Fatalf("%s : %s", s.Title, s.Error)
		case "done":
			return
		}
	}
	t.Fatal("trop long")
}

// Une vidéo de téléphone, en hauteur et sans son, passe dans tous les cadrages.
func TestExportPhoneVideoWithoutSound(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg absent")
	}
	m, dir := newTestModule(t)
	src := filepath.Join(dir, "rec", "tel.mp4")
	if out, err := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=180x400:rate=30:duration=3", "-c:v", "libx264", src).CombinedOutput(); err != nil {
		t.Skipf("ffmpeg sans libx264 : %s", out)
	}
	stale := filepath.Join(dir, "out", "vieux.mp4"+unfinished)
	os.WriteFile(stale, nil, 0o600)
	var jobs []*Job
	for _, c := range [][2]string{{"square", "center"}, {"portrait", "auto"}, {"square", "facecam"}, {"portrait", "blur"}} {
		j, err := m.export(ExportInput{Source: "rec/tel.mp4", Segments: []Segment{{0, 1}, {1.5, 2.5}}, VideoVolume: 1, Voice: true, FadeEdges: true,
			Format: c[0], Reframe: c[1], Cam: &Rect{X: 0.1, Y: 0.1, W: 0.5, H: 0.3}, Name: "tel"}) // même nom exprès, en même temps
		if err != nil {
			t.Fatal(c, err)
		}
		jobs = append(jobs, j)
	}
	for _, j := range jobs {
		wait(t, m, j)
	}
	if got := len(m.Overview(t.Context()).Exports); got != len(jobs) {
		t.Fatalf("%d vidéos, attendu %d", got, len(jobs))
	}
	if left, _ := filepath.Glob(filepath.Join(dir, "out", "*"+unfinished)); len(left) != 0 {
		t.Fatalf("restes : %v", left)
	}
	if _, err := m.captions(CaptionInput{Source: "rec/tel.mp4", Segments: []Segment{{0, 1}}, Language: "fr", Model: "fast"}); err != nil {
		t.Fatal(err)
	}
}

// Une longue tâche ne disparaît pas de la liste parce que 20 autres ont été lancées après elle.
func TestRunningJobStaysListed(t *testing.T) {
	m, _ := newTestModule(t)
	release := make(chan struct{})
	long := m.startJob("download", "longue", "x", func(context.Context, *Job) error { <-release; return nil })
	for range 30 {
		m.startJob("export", "courte", "y", func(context.Context, *Job) error { return nil })
	}
	if !m.running("download", "x") {
		t.Error("tâche en cours oubliée")
	}
	close(release)
	wait(t, m, long)
}
