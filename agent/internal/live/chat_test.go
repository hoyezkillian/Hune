package live

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"math"
	"strings"
	"testing"
)

func quarters(t *testing.T) []byte {
	img := image.NewRGBA(image.Rect(0, 0, 400, 200))
	for y := range 200 {
		for x := range 400 {
			c := color.RGBA{220, 0, 0, 255}
			if x >= 200 {
				c = color.RGBA{0, 200, 0, 255}
			}
			img.Set(x, y, c)
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func shotPixel(t *testing.T, o *OBS, scene string, x, y float64) string {
	t.Helper()
	data, err := o.Shot(t.Context(), scene, 640)
	if err != nil {
		t.Fatal(err)
	}
	_, b64, _ := strings.Cut(data, ",")
	b, _ := base64.StdEncoding.DecodeString(b64)
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	r, g, _, _ := img.At(int(x*float64(img.Bounds().Dx())), int(y*float64(img.Bounds().Dy()))).RGBA()
	switch {
	case r > 0x8000 && g < 0x5000:
		return "rouge"
	case g > 0x8000 && r < 0x5000:
		return "vert"
	}
	return "autre"
}

func TestCropAndStretch(t *testing.T) {
	src := transform{SourceWidth: 1000, SourceHeight: 500, ScaleX: -2, ScaleY: 2}
	yes := true
	m := src.place(Rect{0, 0, 0.5, 0.5}, &Crop{L: 0.1, B: 0.2}, nil, 1920, 1080)
	// En miroir, notre gauche est la droite d'OBS.
	if m["cropRight"] != 100.0 || m["cropLeft"] != 0.0 || m["cropBottom"] != 100.0 || m["scaleX"] != -1.0 || m["boundsType"] != "OBS_BOUNDS_SCALE_INNER" {
		t.Fatalf("%+v", m)
	}
	if m = src.place(full, nil, &yes, 1920, 1080); m["boundsType"] != "OBS_BOUNDS_STRETCH" || m["cropLeft"] != nil {
		t.Fatalf("%+v", m)
	}
	src.ScaleY = 3 // déformé à la main dans OBS : le déplacer ne le redresse pas
	if m = src.place(full, nil, nil, 1920, 1080); m["boundsType"] != "OBS_BOUNDS_STRETCH" {
		t.Fatalf("%+v", m)
	}
	for _, c := range []Crop{{L: -0.1}, {L: 0.5, R: 0.5}, {T: math.NaN()}} {
		if c.valid() {
			t.Errorf("%+v ne doit pas être accepté", c)
		}
	}
}

func TestChatAddress(t *testing.T) {
	want := ChatLook{ID: "abc", Background: "#ffffff", Opacity: 35, Size: 40, Fade: 30, Commands: true, Bubbles: true, Names: "#c06a2b", Border: 8, Color: "#ffd400", Radius: 90, Top: true}
	got, ok := readChat(want.url("http://127.0.0.1:8484/chat-obs?k=secret"))
	if !ok || got != want {
		t.Fatalf("%+v", got)
	}
	bare := ChatLook{ID: "x", Opacity: 0, Size: 28, Color: "#ffffff"}
	if got, _ = readChat(bare.url("http://127.0.0.1:8485/chat-obs?k=autre")); got != bare {
		t.Fatalf("%+v", got)
	}
	// Un chat posé par une version d'avant garde son allure.
	if got, _ = readChat("http://127.0.0.1:8484/chat-obs?bg=0b0b0a&id=a&op=60&size=28&fade=0"); got.Radius != 50 || got.Color != "#ffffff" || got.Bubbles || !got.valid() {
		t.Fatalf("%+v", got)
	}
	for _, u := range []string{"https://streamelements.com/chat-obs?size=28", "http://127.0.0.1:8484/", "::"} {
		if _, ok := readChat(u); ok {
			t.Errorf("%s n'est pas un chat de Hune", u)
		}
	}
	if got, ok = readChat("http://127.0.0.1:8484/chat-obs?id=a&size=9999"); !ok || got.Size != defaultChat.Size || got.ID != "a" {
		t.Fatalf("réglage abîmé : %+v", got)
	}
}
