package editor

import (
	"context"
	"encoding/json"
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
	if n := outputName(dir, `Best of: Malenia / partie 1?`); n != "Best of- Malenia - partie 1-.mp4" {
		t.Errorf("nom %q", n)
	}
	os.WriteFile(filepath.Join(dir, "clip.mp4"), nil, 0o600)
	if n := outputName(dir, "clip"); n != "clip (2).mp4" {
		t.Errorf("nom %q", n)
	}
	if n := outputName(dir, " .. "); !strings.HasPrefix(n, "montage-") {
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
	j, err := m.export(ExportInput{Source: "rec/partie.mp4", Segments: []Segment{{1, 2.5}, {4, 5}}, VideoVolume: 1, Music: "music/theme.mp3", MusicVolume: 0.4, Name: "test"})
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
	if d < 2.3 || d > 2.8 {
		t.Fatalf("durée du montage %v s, attendu 2,5 s", d)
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
