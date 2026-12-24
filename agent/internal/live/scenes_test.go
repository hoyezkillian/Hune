package live

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
)

func near(a, b Rect) bool {
	return math.Abs(a.X-b.X)+math.Abs(a.Y-b.Y)+math.Abs(a.W-b.W)+math.Abs(a.H-b.H) < 0.001
}

// Valeurs vérifiées avec un vrai OBS (voir scenes_obs_test.go).
func TestItemRect(t *testing.T) {
	base := transform{SourceWidth: 960, SourceHeight: 540, ScaleX: 1, ScaleY: 1, Alignment: alignLeft | alignTop, PositionX: 960}
	mirror := base
	mirror.ScaleX = -1 // webcam en miroir : dessinée à gauche du point d'accroche
	centered := base
	centered.Alignment, centered.PositionY = 0, 540
	cropped := base
	cropped.CropLeft = 480
	fit := base // 16:9 dans un cadre carré, collé en bas à droite
	fit.PositionX, fit.BoundsType, fit.BoundsWidth, fit.BoundsHeight, fit.BoundsAlign = 0, "OBS_BOUNDS_SCALE_INNER", 960, 960, alignRight|alignBottom
	for name, c := range map[string]struct {
		t    transform
		want Rect
	}{
		"libre":   {base, Rect{0.5, 0, 0.5, 0.5}},
		"miroir":  {mirror, Rect{0, 0, 0.5, 0.5}},
		"centré":  {centered, Rect{0.25, 0.25, 0.5, 0.5}},
		"rogné":   {cropped, Rect{0.5, 0, 0.25, 0.5}},
		"encadré": {fit, Rect{0, 420.0 / 1080, 0.5, 0.5}},
	} {
		if got := c.t.rect(1920, 1080); got == nil || !near(*got, c.want) {
			t.Errorf("%s : %+v au lieu de %+v", name, got, c.want)
		}
	}
	base.Rotation = 90
	if base.rect(1920, 1080) != nil {
		t.Error("un élément tourné n'a pas de cadre simple")
	}
}

func TestPlaceThenReadBack(t *testing.T) {
	want := Rect{0.72, 0.7, 0.26, 0.26}
	b, _ := json.Marshal(want.place(1920, 1080))
	tr := transform{SourceWidth: 1280, SourceHeight: 720, ScaleX: 1, ScaleY: 1}
	if err := json.Unmarshal(b, &tr); err != nil {
		t.Fatal(err)
	}
	if got := tr.rect(1920, 1080); !near(*got, want) {
		t.Fatalf("%+v", *got)
	}
	for _, r := range []Rect{{0, 0, 0, 1}, {math.NaN(), 0, 1, 1}, {0, 99, 1, 1}} {
		if r.valid() {
			t.Errorf("%+v ne doit pas être accepté", r)
		}
	}
}

func TestScreenAndWindowNames(t *testing.T) {
	var list []Choice
	for _, n := range []string{
		"DELL U2720Q: 2560x1440 @ 0,0 (Moniteur principal)", // Windows
		"LG: 1920x1080 @ 2560,180", "BenQ: 1080x1920 @ -1080,0",
		"Screen HDMI-1 (1920x1080 @ 2560,1260)", // Linux
	} {
		c := Choice{Label: n}
		c.Screen, c.Detail = parseScreen(n)
		list = append(list, c)
	}
	nameScreens(list)
	want := [][2]string{
		{"Écran principal", "DELL U2720Q · 2560 × 1440"}, {"Écran de droite", "LG · 1920 × 1080"},
		{"Écran de gauche", "BenQ · 1080 × 1920"}, {"Écran de droite 2", "Screen HDMI-1 · 1920 × 1080"},
	}
	for i, c := range list {
		if c.Label != want[i][0] || c.Detail != want[i][1] {
			t.Errorf("%q / %q", c.Label, c.Detail)
		}
	}
	if l, d := parseWindow("[chrome.exe]: Twitch [live]"); l != "Twitch [live]" || d != "chrome" {
		t.Errorf("%q / %q", l, d)
	}
}

func TestLocalOBS(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	if _, _, err := localOBS(path, false); err == nil {
		t.Fatal("OBS absent")
	}
	write := func(s string) { _ = os.WriteFile(path, []byte(s), 0o600) }
	write(`{"alerts_enabled":true,"auth_required":true,"server_enabled":false,"server_password":"abc","server_port":4460}`)
	if _, _, err := localOBS(path, true); err == nil {
		t.Fatal("OBS ouvert réécrirait son fichier : il faut le fermer d'abord")
	}
	addr, pw, err := localOBS(path, false)
	if err != nil || addr != "127.0.0.1:4460" || pw != "abc" {
		t.Fatal(addr, pw, err)
	}
	var cfg map[string]any
	b, _ := os.ReadFile(path)
	_ = json.Unmarshal(b, &cfg)
	if cfg["server_enabled"] != true || cfg["alerts_enabled"] != true || cfg["server_port"] != 4460.0 {
		t.Fatalf("%s", b)
	}
	// Sans mot de passe, Hune en crée un plutôt que d'ouvrir OBS à tout le réseau.
	write(`{"server_enabled":false}`)
	if _, pw, err = localOBS(path, false); err != nil || len(pw) < 20 {
		t.Fatal(pw, err)
	}
	write(`{"server_enabled":true,"auth_required":false,"server_password":"abc"}`)
	if addr, pw, err = localOBS(path, true); err != nil || pw != "" || addr != "127.0.0.1:4455" {
		t.Fatal(addr, pw, err)
	}
}

func TestVolumeCurve(t *testing.T) {
	for _, p := range []float64{0, 25, 50, 100} {
		if got := volumePercent(volumeMul(p)); got != p {
			t.Errorf("%v devient %v", p, got)
		}
	}
	if volumePercent(3) != 100 {
		t.Error("au plus 100 %")
	}
}

func TestTextColor(t *testing.T) {
	n, ok := obsColor("#e5735f")
	if !ok || n != 0xFF5F73E5 {
		t.Fatalf("%x", n)
	}
	if got := readColor(float64(n)); got != "#e5735f" {
		t.Fatal(got)
	}
	if readColor(nil) != "#ffffff" {
		t.Fatal("blanc par défaut")
	}
	if _, ok := obsColor("red"); ok {
		t.Fatal("couleur invalide acceptée")
	}
}

func TestChoiceKind(t *testing.T) {
	for kind, want := range map[string]sourceKind{
		"wasapi_input_capture":          {"mic", "wasapi_input_capture", "device_id"},
		"wasapi_output_capture":         {"desktop", "wasapi_output_capture", "device_id"},
		"wasapi_process_output_capture": {"window", "wasapi_process_output_capture", "window"},
		"monitor_capture":               {"screen", "monitor_capture", "monitor_id"},
		"ffmpeg_source":                 {"media", "ffmpeg_source", ""},
	} {
		if got := choiceKind(kind); got != want {
			t.Errorf("%s : %+v", kind, got)
		}
	}
}
