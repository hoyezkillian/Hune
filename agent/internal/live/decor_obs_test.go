package live

import (
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Avec un vrai OBS (voir scenes_obs_test.go) : contour, coins, transparence, puis tout enlever.
func TestDecorWithRealOBS(t *testing.T) {
	addr := os.Getenv("HUNE_TEST_OBS")
	if addr == "" {
		t.Skip("HUNE_TEST_OBS non réglé")
	}
	ctx := t.Context()
	o := NewOBS(addr, os.Getenv("HUNE_TEST_OBS_PASSWORD"))
	dir := t.TempDir()
	o.decorDir = filepath.Join(dir, "decor")
	defer o.Close()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	scene, _, err := o.CreateScene(ctx, "empty", "Essai contour")
	must(err)
	defer func() { _ = o.RemoveScene(ctx, scene) }()
	cw, ch, err := o.canvas(ctx) // des images à la forme d'OBS, pour couvrir toute la scène
	must(err)
	add := func(name string, c color.Color) Added {
		t.Helper()
		img := image.NewRGBA(image.Rect(0, 0, int(cw), int(ch)))
		draw.Draw(img, img.Bounds(), image.NewUniform(c), image.Point{}, draw.Src)
		path := filepath.Join(dir, name)
		f, err := os.Create(path)
		must(err)
		must(png.Encode(f, img))
		must(f.Close())
		a, err := o.Add(ctx, scene, NewItem{Kind: "image", File: path})
		must(err)
		time.Sleep(500 * time.Millisecond)
		return a
	}
	full := Rect{0, 0, 1, 1}
	back := add("fond.png", color.RGBA{255, 0, 0, 255})
	must(o.Change(ctx, scene, back.ID, ItemChange{Rect: &full}))
	front := add("devant.png", color.RGBA{0, 255, 0, 255})
	must(o.Change(ctx, scene, front.ID, ItemChange{Rect: &full}))

	set := func(d Decor) {
		t.Helper()
		must(o.Change(ctx, scene, front.ID, ItemChange{Decor: &d}))
		time.Sleep(700 * time.Millisecond)
	}
	want := func(what string, x, y float64, colour string) {
		t.Helper()
		if got := shotPixel(t, o, scene, x, y); got != colour {
			t.Errorf("%s : %s au lieu de %s", what, got, colour)
		}
	}
	set(Decor{Color: "#ffffff", Radius: 50, Opacity: 100})
	want("coin arrondi", 0.01, 0.02, "rouge")
	want("milieu", 0.5, 0.5, "vert")
	// Un contour ajouté après l'arrondi : il suit l'arrondi, les coins restent vides.
	set(Decor{Border: 60, Color: "#ff0000", Radius: 50, Opacity: 100})
	want("contour", 0.5, 0.02, "rouge")
	want("dans le contour", 0.5, 0.5, "vert")
	set(Decor{Border: 60, Color: "#00ff00", Radius: 50, Opacity: 100})
	want("coin avec contour", 0.01, 0.02, "rouge")
	set(Decor{Color: "#ffffff", Fade: 40, Opacity: 100})
	want("bord fondu", 0.004, 0.5, "rouge")
	want("milieu du fondu", 0.5, 0.5, "vert")
	set(noDecor)
	want("tout enlevé", 0.01, 0.02, "vert")
	if left, _ := filepath.Glob(filepath.Join(o.decorDir, "decor-*")); len(left) > 0 {
		t.Errorf("images laissées : %v", left)
	}
}
