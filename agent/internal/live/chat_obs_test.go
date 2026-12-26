package live

import (
	"encoding/base64"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Avec un vrai OBS (voir scenes_obs_test.go) : couper, étirer, retourner, puis relire la place.
func TestSidesWithRealOBS(t *testing.T) {
	addr := os.Getenv("HUNE_TEST_OBS")
	if addr == "" {
		t.Skip("HUNE_TEST_OBS non réglé")
	}
	ctx := t.Context()
	o := NewOBS(addr, os.Getenv("HUNE_TEST_OBS_PASSWORD"))
	o.chatPage = os.Getenv("HUNE_TEST_CHAT_PAGE") // facultatif : http://127.0.0.1:8484/chat-obs?k=…
	defer o.Close()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	cw, ch, err := o.canvas(ctx)
	must(err)
	ratio := cw / ch
	scene, _, err := o.CreateScene(ctx, "empty", "Essai côtés")
	must(err)
	defer func() { _ = o.RemoveScene(ctx, scene) }()
	read := func(id int) SceneItem {
		t.Helper()
		st, err := o.State(ctx)
		must(err)
		for _, s := range st.Scenes {
			for _, i := range s.Items {
				if s.Name == scene && i.ID == id {
					return i
				}
			}
		}
		t.Fatal("élément absent")
		return SceneItem{}
	}
	// Quatre couleurs dans une image de 400 × 200 : on voit ce qui est coupé et de quel côté.
	png := filepath.Join(t.TempDir(), "quarts.png")
	must(os.WriteFile(png, quarters(t), 0o600))
	a, err := o.Add(ctx, scene, NewItem{Kind: "image", File: png})
	must(err)
	time.Sleep(700 * time.Millisecond)
	pixel := func(x, y float64) string { return shotPixel(t, o, scene, x, y) }

	for _, mirror := range []float64{1, -1} {
		must(o.Request(ctx, "SetSceneItemTransform", map[string]any{"sceneName": scene, "sceneItemId": a.ID, "sceneItemTransform": map[string]any{
			"boundsType": "OBS_BOUNDS_NONE", "scaleX": mirror, "scaleY": 1, "positionX": 0, "positionY": 0, "alignment": 5, "cropLeft": 0, "cropRight": 0, "cropTop": 0, "cropBottom": 0}}, nil))
		left, right := "rouge", "vert"
		if mirror < 0 {
			left, right = right, left
		}
		// Coupé à gauche de moitié : il ne reste que la couleur de droite.
		at, crop, off := Rect{0.5, 0.25, 0.25, 0.5}, Crop{L: 0.5}, false
		must(o.Change(ctx, scene, a.ID, ItemChange{Rect: &at, Crop: &crop, Stretch: &off}))
		time.Sleep(200 * time.Millisecond)
		it := read(a.ID)
		if it.Crop != crop || it.Stretched || math.Abs(it.Rect.W/it.Rect.H*ratio-1) > 0.02 {
			t.Errorf("miroir %v, coupé : %+v %+v", mirror, it, *it.Rect)
		}
		if got := pixel(it.Rect.X+it.Rect.W*0.2, it.Rect.Y+it.Rect.H*0.25); got != right {
			t.Errorf("miroir %v, coupé à gauche : %s au lieu de %s", mirror, got, right)
		}
		// Étiré sur tout l'écran, puis déplacé : la déformation et le miroir restent.
		at, crop, on := Rect{0, 0, 1, 0.5}, Crop{}, true
		must(o.Change(ctx, scene, a.ID, ItemChange{Rect: &at, Crop: &crop, Stretch: &on}))
		at = Rect{0, 0.5, 1, 0.5}
		must(o.Change(ctx, scene, a.ID, ItemChange{Rect: &at}))
		time.Sleep(200 * time.Millisecond)
		if it = read(a.ID); !it.Stretched || *it.Rect != at {
			t.Errorf("miroir %v, étiré : %+v %+v", mirror, it, *it.Rect)
		}
		if l, r := pixel(0.05, 0.6), pixel(0.95, 0.6); l != left || r != right {
			t.Errorf("miroir %v, étiré : %s %s", mirror, l, r)
		}
	}

	if o.chatPage == "" {
		return
	}
	must(o.Change(ctx, scene, a.ID, ItemChange{Rect: &full, Crop: &Crop{}}))
	c, err := o.Add(ctx, scene, NewItem{Kind: "chat", Chat: defaultChat})
	must(err)
	at := Rect{0.02, 0.1, 0.3, 0.8}
	look := ChatLook{Background: "#1d2f4a", Opacity: 80, Size: 40, Bubbles: true, Names: "#b4622d", Border: 6, Color: "#ffffff", Radius: 60}
	must(o.Change(ctx, scene, c.ID, ItemChange{Rect: &at, Chat: &look}))
	it := read(c.ID)
	if look.ID = it.Chat.ID; it.Kind != "chat" || *it.Chat != look || !near(*it.Rect, at) {
		t.Fatalf("%+v %+v %+v", it, *it.Rect, it.Chat)
	}
	time.Sleep(4 * time.Second)
	if dir := os.Getenv("HUNE_TEST_SHOTS"); dir != "" {
		img, err := o.Shot(ctx, scene, 1280)
		must(err)
		b, _ := base64.StdEncoding.DecodeString(img[len("data:image/jpg;base64,"):])
		must(os.WriteFile(filepath.Join(dir, "chat.jpg"), b, 0o600))
	}
}
