package toolbox

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/pdfcpu/pdfcpu/pkg/api"
)

// newTest : un module dont les Téléchargements sont un dossier jetable.
func newTest(t *testing.T) *Module {
	t.Helper()
	m := New(t.TempDir(), Deps{Local: true, Tool: func(_ context.Context, name string, _ func(string)) (string, error) {
		return exec.LookPath(name)
	}})
	m.downloads = t.TempDir()
	m.output = filepath.Join(m.downloads, "Hune")
	return m
}

func put(t *testing.T, m *Module, name string, body []byte) string {
	t.Helper()
	id, err := m.receive(name, bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func wait(t *testing.T, m *Module, j Job, err error) Job {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
	for range 1200 {
		for _, x := range m.Overview().Jobs {
			if x.ID == j.ID && x.State != "running" {
				return x
			}
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("tâche jamais finie")
	return Job{}
}

func jpg(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := range img.Pix {
		img.Pix[i] = 200
	}
	img.Set(1, 1, color.Black)
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestFitStaysUnderTheLimit(t *testing.T) {
	for _, c := range []struct {
		seconds   float64
		limit     int
		side, fps int
	}{{15, 20, 1440, 60}, {60, 20, 1080, 30}, {120, 20, 720, 30}, {300, 20, 480, 30}, {600, 20, 240, 30}, {600, 500, 1080, 60}} {
		got, err := fit(c.seconds, c.limit, true, 0.95)
		if err != nil {
			t.Fatalf("%v s dans %d Mo : %v", c.seconds, c.limit, err)
		}
		if got.side != c.side || got.fps != c.fps {
			t.Errorf("%v s dans %d Mo : %dp à %d i/s, attendu %dp à %d", c.seconds, c.limit, got.side, got.fps, c.side, c.fps)
		}
		if size := float64(got.video+got.audio) * 125 * c.seconds; size > float64(c.limit)*1e6*0.95 {
			t.Errorf("%v s : %v octets prévus, plus que la limite", c.seconds, size)
		}
	}
	if _, err := fit(4*3600, 20, true, 0.95); err == nil {
		t.Error("une vidéo de 4 h ne peut pas tenir dans 20 Mo")
	}
	if _, err := fit(0, 20, true, 0.95); err == nil {
		t.Error("durée inconnue : il faut une erreur, pas une division par zéro")
	}
}

func TestParseMedia(t *testing.T) {
	md := parseMedia(`  Duration: 01:02:03.50, start: 0.000000, bitrate: 9000 kb/s
  Stream #0:0[0x1](und): Video: hevc (Main 10) (hvc1 / 0x31637668), yuv420p10le(tv, bt2020nc/bt2020/arib-std-b67), 1920x1080, 9000 kb/s, 30 fps (default)
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 44100 Hz, stereo (default)`)
	if md.seconds != 3723.5 || md.video != "hevc" || md.pixels != "yuv420p10le" || md.width != 1920 || md.height != 1080 || !md.hdr || md.audio != "aac" {
		t.Errorf("%+v", md)
	}
	song := parseMedia("  Stream #0:0: Audio: mp3, 44100 Hz\n  Stream #0:1: Video: mjpeg, yuvj420p, 600x600 (attached pic)")
	if song.video != "" || song.audio != "mp3" {
		t.Errorf("la pochette d'une musique n'est pas une vidéo : %+v", song)
	}
}

func TestVideoLink(t *testing.T) {
	for link, youtube := range map[string]bool{
		"https://www.youtube.com/watch?v=abc": true, "https://youtu.be/abc": true, " https://www.youtube.com/shorts/abc ": true,
		"https://vm.tiktok.com/ZM123/": false, "https://www.tiktok.com/@moi/video/1": false,
	} {
		if _, yt, err := videoLink(link); err != nil || yt != youtube {
			t.Errorf("%s : %v %v", link, yt, err)
		}
	}
	for _, link := range []string{"", "bonjour", "file:///etc/passwd", "https://youtube.com.evil.com/x", "https://evilyoutube.com/x", "https://a@youtube.com/x", "https://youtube.com:8080/x", "http://127.0.0.1/", "--exec=x"} {
		if _, _, err := videoLink(link); err == nil {
			t.Errorf("%q aurait dû être refusé", link)
		}
	}
	m := newTest(t)
	if _, err := m.link("https://youtu.be/abc", false); err == nil {
		t.Error("sans confirmation du droit de récupérer la vidéo, rien ne doit partir")
	}
	args := linkArgs("https://youtu.be/-x", "/tmp", "ffmpeg", "deno")
	if n := len(args); args[n-2] != "--" {
		t.Error("le lien doit venir après « -- » pour ne jamais être lu comme une option")
	}
}

func TestParsePages(t *testing.T) {
	got, err := parsePages("3, 1-2;5", 5)
	if err != nil || strings.Join(got, " ") != "3 1 2 5" {
		t.Errorf("%v %v", got, err)
	}
	for _, s := range []string{"", ",", "a", "0", "6", "3-1", "1-", "-2", "1-2-3"} {
		if _, err := parsePages(s, 5); err == nil {
			t.Errorf("%q aurait dû être refusé", s)
		}
	}
}

func TestSafeName(t *testing.T) {
	for in, want := range map[string]string{`a/b:c?.mp4`: "a-b-c-.mp4", "été.jpg": "été.jpg", " .. x. .pdf": "x.pdf"} {
		if got := safeName(in); got != want {
			t.Errorf("%q : %q, attendu %q", in, got, want)
		}
	}
	for _, in := range []string{"CON.mp4", "com1.pdf", ".mp4"} {
		if got := safeName(in); !strings.HasPrefix(got, "fichier-") {
			t.Errorf("%q : %q", in, got)
		}
	}
	if got := safeName(strings.Repeat("é", 300) + ".mp4"); len([]rune(got)) != 104 {
		t.Errorf("nom trop long : %d", len([]rune(got)))
	}
}

func TestPDF(t *testing.T) {
	m := newTest(t)
	ctx := context.Background()
	count := func(j Job) int {
		t.Helper()
		if j.State != "done" {
			t.Fatalf("%+v", j)
		}
		n, err := api.PageCountFile(ctx, j.path)
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	// Trois images, une page chacune
	j, err := m.pdf([]string{put(t, m, "a.jpg", jpg(t, 400, 300)), put(t, m, "b.jpg", jpg(t, 300, 400)), put(t, m, "c.JPG", jpg(t, 50, 50))}, "")
	three := wait(t, m, j, err)
	if count(three) != 3 {
		t.Error("3 images = 3 pages")
	}
	dims, err := api.PageDimsFile(ctx, three.path)
	if err != nil || dims[0].Width < dims[0].Height || dims[1].Width > dims[1].Height {
		t.Errorf("une image large doit donner une page couchée : %v %v", dims, err)
	}
	raw, _ := os.ReadFile(three.path)
	// Deux PDF et une image
	j, err = m.pdf([]string{put(t, m, "x.pdf", raw), put(t, m, "y.pdf", raw), put(t, m, "z.jpg", jpg(t, 10, 10))}, "")
	seven := wait(t, m, j, err)
	if count(seven) != 7 {
		t.Error("3 + 3 + 1 = 7 pages")
	}
	raw, _ = os.ReadFile(seven.path)
	j, err = m.pdf([]string{put(t, m, "cours.pdf", raw)}, "7, 1-2")
	some := wait(t, m, j, err)
	if count(some) != 3 || some.File != "cours (pages choisies).pdf" {
		t.Errorf("%+v", some)
	}
	j, err = m.pdf([]string{put(t, m, "faux.pdf", []byte("pas un pdf"))}, "")
	if bad := wait(t, m, j, err); bad.State != "error" || !strings.Contains(bad.Error, "faux.pdf") {
		t.Errorf("l'erreur doit nommer le fichier : %+v", bad)
	}
	if left, _ := os.ReadDir(m.work); len(left) != 0 {
		t.Errorf("les fichiers déposés doivent être effacés : %v", left)
	}
}

func TestSortAndUndo(t *testing.T) {
	m := newTest(t)
	old := time.Now().Add(-time.Hour)
	add := func(name, body string, at time.Time) {
		p := filepath.Join(m.downloads, name)
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		_ = os.Chtimes(p, at, at)
	}
	for _, n := range []string{"photo.JPG", "film.mkv", "cours.pdf", "setup.exe", "inconnu.xyz", "encours.mp4.crdownload", "raccourci.lnk", "Dossier/dedans.jpg"} {
		add(n, n, old)
	}
	add("recent.png", "x", time.Now())
	add("Images/photo.JPG", "déjà là", old)

	list, err := m.preview(time.Now())
	if err != nil || len(list) != 4 {
		t.Fatalf("%+v %v", list, err)
	}
	res, err := m.sort([]string{"Images", "Vidéos", "Documents"}, time.Now())
	if err != nil || res.Moved != 3 {
		t.Fatalf("%+v %v", res, err)
	}
	read := func(p string) string { b, _ := os.ReadFile(filepath.Join(m.downloads, p)); return string(b) }
	if read("Images/photo.JPG") != "déjà là" || read("Images/photo (2).JPG") != "photo.JPG" {
		t.Error("un fichier du même nom ne doit jamais être écrasé")
	}
	for _, n := range []string{"setup.exe", "inconnu.xyz", "encours.mp4.crdownload", "raccourci.lnk", "Dossier/dedans.jpg", "recent.png"} {
		if read(n) == "" {
			t.Errorf("%s ne devait pas bouger", n)
		}
	}
	if m.Overview().CanUndo != 3 {
		t.Error("3 fichiers à remettre")
	}
	res, err = m.undo()
	if err != nil || res.Moved != 3 || read("photo.JPG") != "photo.JPG" || read("film.mkv") == "" || m.Overview().CanUndo != 0 {
		t.Errorf("%+v %v", res, err)
	}
	if _, err := os.Stat(filepath.Join(m.downloads, "Vidéos")); err == nil {
		t.Error("un dossier créé pour rien doit repartir")
	}
	if read("Images/photo.JPG") != "déjà là" {
		t.Error("ce qui était déjà rangé ne bouge pas")
	}
}

func TestRoutes(t *testing.T) {
	m := newTest(t)
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	do := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		return w
	}
	if w := do("POST", "/api/toolbox/files?name=virus.exe", "x"); w.Code != 400 {
		t.Errorf("type refusé : %d", w.Code)
	}
	if w := do("POST", "/api/toolbox/convert", `{"file":"inconnu","to":"mp4"}`); w.Code != 400 {
		t.Errorf("fichier inconnu : %d", w.Code)
	}
	w := do("POST", "/api/toolbox/files?name="+`..%5C..%5Cphoto.jpg`, "x")
	var up struct{ ID string }
	_ = json.Unmarshal(w.Body.Bytes(), &up)
	if m.uploads[up.ID].name != "photo.jpg" {
		t.Errorf("le chemin doit être retiré du nom : %+v", m.uploads)
	}
	var j Job
	w = do("POST", "/api/toolbox/save?kind=image&name=..%2Fdessin.png", "image")
	_ = json.Unmarshal(w.Body.Bytes(), &j)
	j = wait(t, m, j, nil)
	w = do("GET", "/api/toolbox/jobs/"+j.ID+"/file", "")
	if w.Body.String() != "image" || !strings.Contains(w.Header().Get("Content-Disposition"), "dessin.png") {
		t.Errorf("%+v %q %v", j, w.Body.String(), w.Header())
	}
	if filepath.Dir(j.path) != m.output {
		t.Errorf("rangé au mauvais endroit : %s", j.path)
	}
	if !isWindows {
		if w := do("POST", "/api/toolbox/capture", `{"delay":0}`); w.Code != 400 {
			t.Errorf("capture hors Windows : %d", w.Code)
		}
	}
}

// ── Avec un vrai ffmpeg ──────────────────────────────────────

func ffmpegFile(t *testing.T, name string, args ...string) []byte {
	t.Helper()
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg absent")
	}
	p := filepath.Join(t.TempDir(), name)
	if out, err := exec.Command(ff, append(append([]string{"-v", "error"}, args...), p)...).CombinedOutput(); err != nil {
		t.Fatalf("%v : %s", err, out)
	}
	b, _ := os.ReadFile(p)
	return b
}

func TestRealFFmpeg(t *testing.T) {
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg absent")
	}
	// Du bruit : le pire cas pour un encodeur. En vertical, comme un téléphone.
	noise := []string{"-f", "lavfi", "-i", "color=gray:s=720x1280:r=30,noise=alls=80:allf=t", "-f", "lavfi", "-i", "sine", "-t", "8"}
	big := ffmpegFile(t, "clip.mkv", append(noise, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-c:a", "libopus")...)
	if len(big) < 11e6 {
		t.Fatalf("vidéo d'essai trop légère : %d", len(big))
	}
	m := newTest(t)
	var kinds []string
	m.OnDone = func(k string) { kinds = append(kinds, k) }
	info := func(j Job) media {
		t.Helper()
		if j.State != "done" {
			t.Fatalf("%+v", j)
		}
		md, err := probe(context.Background(), ff, j.path)
		if err != nil {
			t.Fatal(err)
		}
		return md
	}
	j, err := m.convert(put(t, m, "clip.mkv", big), "discord", 10)
	small := wait(t, m, j, err)
	if md := info(small); small.Bytes >= 10e6 || small.Bytes < 6e6 || md.video != "h264" || md.audio != "aac" || md.width >= md.height {
		t.Errorf("%+v %+v", small, md)
	}
	j, err = m.convert(put(t, m, "clip.mkv", big), "mp4", 0)
	if md := info(wait(t, m, j, err)); md.video != "h264" || md.audio != "aac" {
		t.Errorf("%+v", md)
	}
	j, err = m.convert(put(t, m, "clip.mkv", big), "mp3", 0)
	if md := info(wait(t, m, j, err)); md.video != "" || md.audio != "mp3" {
		t.Errorf("%+v", md)
	}
	j, err = m.convert(put(t, m, "clip.mkv", big), "gif", 0)
	if md := info(wait(t, m, j, err)); md.video != "gif" || md.width != 320 {
		t.Errorf("%+v", md)
	}
	// Vidéo HDR d'iPhone, sans son, à la taille impaire
	hdr := ffmpegFile(t, "hdr.mov", "-f", "lavfi", "-i", "testsrc2=s=641x361:r=30", "-t", "1", "-vf", "pad=642:362,format=yuv420p10le",
		"-c:v", "libx265", "-x265-params", "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc", "-tag:v", "hvc1")
	j, err = m.convert(put(t, m, "hdr.mov", hdr), "mp4", 0)
	if md := info(wait(t, m, j, err)); md.pixels != "yuv420p" || md.hdr {
		t.Errorf("%+v", md)
	}
	song := ffmpegFile(t, "son.wav", "-f", "lavfi", "-i", "sine", "-t", "120")
	j, err = m.convert(put(t, m, "son.wav", song), "discord", 10)
	if md := info(wait(t, m, j, err)); md.audio != "mp3" {
		t.Errorf("%+v", md)
	}
	j, err = m.convert(put(t, m, "abime.mp4", []byte("rien")), "mp4", 0)
	if bad := wait(t, m, j, err); bad.State != "error" || !strings.Contains(bad.Error, "illisible") {
		t.Errorf("%+v", bad)
	}
	if want := []string{"discord", "mp4", "mp3", "gif", "mp4", "discord"}; !slices.Equal(kinds, want) {
		t.Errorf("tâches réussies : %v", kinds)
	}
}

// Une vraie photo d'iPhone : HUNE_TEST_HEIC=photo.heic (ffmpeg 8.1 ou plus dans le PATH).
func TestRealHEIC(t *testing.T) {
	src := os.Getenv("HUNE_TEST_HEIC")
	if src == "" {
		t.Skip("HUNE_TEST_HEIC absent")
	}
	raw, err := os.ReadFile(src)
	if err != nil {
		t.Fatal(err)
	}
	m := newTest(t)
	j, err := m.convert(put(t, m, "photo.HEIC", raw), "jpg", 0)
	got := wait(t, m, j, err)
	if got.State != "done" {
		t.Fatalf("%+v", got)
	}
	f, _ := os.Open(got.path)
	defer f.Close()
	cfg, _, err := image.DecodeConfig(f)
	if err != nil || cfg.Width*cfg.Height < heicPixels(raw) {
		t.Errorf("photo incomplète : %dx%d %v", cfg.Width, cfg.Height, err)
	}
	j, err = m.pdf([]string{put(t, m, "photo.heic", raw)}, "")
	if got := wait(t, m, j, err); got.State != "done" {
		t.Errorf("%+v", got)
	}
}

// La croix oublie une tâche finie, jamais son fichier ; une tâche en cours reste dans la liste.
func TestForgetKeepsTheFile(t *testing.T) {
	m := newTest(t)
	file := filepath.Join(t.TempDir(), "clip.mp4")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	m.jobs = []*Job{{ID: "run", State: "running"}, {ID: "ok", State: "done", path: file}, {ID: "ko", State: "error"}}
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	for _, c := range []struct {
		id   string
		code int
	}{{"run", http.StatusConflict}, {"ok", http.StatusNoContent}, {"ok", http.StatusNoContent}, {"ko", http.StatusNoContent}} {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest("DELETE", "/api/toolbox/jobs/"+c.id, nil))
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
