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

func TestBehindValid(t *testing.T) {
	for _, b := range []Behind{{Method: "nvidia"}, {Method: "ai"}, {Method: "none"}, {"green", "green", 40}, {"green", "blue", 100}} {
		if !b.valid() {
			t.Errorf("refusé : %+v", b)
		}
	}
	for _, b := range []Behind{{}, {Method: "magie"}, {"green", "red", 40}, {"green", "green", 0}, {"green", "green", 101}} {
		if b.valid() {
			t.Errorf("accepté : %+v", b)
		}
	}
}

// Une webcam et sa photo comptent pour un seul élément quand on change l'ordre.
func TestNeighbour(t *testing.T) {
	var items []rawItem // du fond vers le premier plan
	for _, n := range []string{"Jeu", "Fond", "Webcam", "Chat"} {
		items = append(items, rawItem{Name: n})
	}
	photos := map[string]*behindKept{"Webcam": {Source: "Webcam", input: "Fond"}}
	for _, c := range []struct {
		what         string
		from, by, to int
	}{
		{"jeu devant la webcam", 0, 1, 2},
		{"jeu déjà au fond", 0, -1, 0},
		{"webcam derrière le jeu", 2, -1, 0},
		{"webcam devant le chat", 2, 1, 3},
		{"chat derrière la webcam et sa photo", 3, -1, 1},
	} {
		if got := neighbour(items, c.from, c.by, photos); got != c.to {
			t.Errorf("%s : %d au lieu de %d", c.what, got, c.to)
		}
	}
	// La webcam n'est plus dans cette scène : l'image est un élément comme un autre.
	if got := neighbour([]rawItem{{Name: "Fond"}, {Name: "Chat"}}, 1, -1, photos); got != 0 {
		t.Errorf("image seule : %d", got)
	}
}

func TestDressPhoto(t *testing.T) {
	photo := image.NewRGBA(image.Rect(0, 0, 400, 100)) // rouge, avec des bords bleus qui doivent être coupés
	draw.Draw(photo, photo.Bounds(), image.NewUniform(color.RGBA{0, 0, 255, 255}), image.Point{}, draw.Src)
	draw.Draw(photo, image.Rect(140, 0, 260, 100), image.NewUniform(color.RGBA{255, 0, 0, 255}), image.Point{}, draw.Src)
	f := frame{sw: 100, sh: 100, aspect: 1}
	at := func(d Decor, x, y int) color.NRGBA {
		return color.NRGBAModel.Convert(d.dress(photo, f).At(x, y)).(color.NRGBA)
	}
	if c := at(noDecor, 1, 50); c.R < 250 || c.B > 5 {
		t.Errorf("la photo n'est pas recadrée au milieu : %+v", c)
	}
	round := Decor{Border: 100, Color: "#00ff00", Radius: 50, Opacity: 100}
	if c := at(round, 1, 1); c.A != 0 {
		t.Errorf("coin visible : %+v", c)
	}
	if c := at(round, 50, 3); c.G < 250 || c.R > 5 || c.A < 250 {
		t.Errorf("contour : %+v", c)
	}
	if c := at(round, 50, 50); c.R < 250 || c.G > 5 {
		t.Errorf("milieu : %+v", c)
	}
	if c := at(Decor{Color: "#ffffff", Opacity: 50}, 50, 50); c.A < 126 || c.A > 129 {
		t.Errorf("opacité : %+v", c)
	}
}

// Avec un vrai OBS (voir scenes_obs_test.go) : une image à fond vert joue le rôle de la webcam.
func TestBehindWithRealOBS(t *testing.T) {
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
	must(os.MkdirAll(o.decorDir, 0o700))
	scene, _, err := o.CreateScene(ctx, "empty", "Essai fond")
	must(err)
	defer func() { _ = o.RemoveScene(ctx, scene) }()
	cw, ch, err := o.canvas(ctx)
	must(err)
	w, h := int(cw), int(ch)
	save := func(path string, back, person color.Color) string {
		t.Helper()
		img := image.NewRGBA(image.Rect(0, 0, w, h))
		draw.Draw(img, img.Bounds(), image.NewUniform(back), image.Point{}, draw.Src)
		draw.Draw(img, image.Rect(w*4/10, h*4/10, w*6/10, h*6/10), image.NewUniform(person), image.Point{}, draw.Src)
		f, err := os.Create(path)
		must(err)
		must(png.Encode(f, img))
		must(f.Close())
		return path
	}
	red, green, blue := color.RGBA{255, 0, 0, 255}, color.RGBA{0, 255, 0, 255}, color.RGBA{0, 0, 255, 255}
	game, err := o.Add(ctx, scene, NewItem{Kind: "image", File: save(filepath.Join(dir, "jeu.png"), blue, blue)})
	must(err)
	cam, err := o.Add(ctx, scene, NewItem{Kind: "image", File: save(filepath.Join(dir, "webcam.png"), green, blue)})
	must(err)
	time.Sleep(500 * time.Millisecond)
	must(o.Change(ctx, scene, game.ID, ItemChange{Rect: &Rect{0, 0, 1, 1}}))
	must(o.Change(ctx, scene, cam.ID, ItemChange{Rect: &Rect{0, 0, 1, 1}}))

	set := func(c BehindChange) {
		t.Helper()
		items, err := o.sceneItems(ctx, scene)
		must(err)
		for _, it := range items {
			if it.ID == cam.ID {
				must(o.setBehind(ctx, scene, it, c))
			}
		}
	}
	items := func() []SceneItem {
		t.Helper()
		st, err := o.State(ctx)
		must(err)
		for _, s := range st.Scenes {
			if s.Name == scene {
				return s.Items
			}
		}
		return nil
	}
	want := func(what string, x, y float64, colour string) {
		t.Helper()
		time.Sleep(600 * time.Millisecond)
		if got := shotPixel(t, o, scene, x, y); got != colour {
			t.Errorf("%s : %s au lieu de %s", what, got, colour)
		}
	}
	greenScreen := Behind{"green", "green", 40}
	set(BehindChange{Behind: greenScreen, file: save(filepath.Join(o.decorDir, "photo.png"), red, red)})
	want("la photo remplace le fond", 0.1, 0.5, "rouge")
	want("la personne reste devant", 0.5, 0.5, "autre")
	list := items()
	if len(list) != 2 || list[0].Behind == nil || *list[0].Behind != greenScreen || list[1].Behind != nil {
		t.Fatalf("la photo ne doit pas être un élément à part : %+v", list)
	}

	// Rond avec un contour, puis plus petit : la photo suit.
	must(o.Change(ctx, scene, cam.ID, ItemChange{Decor: &Decor{Border: 60, Color: "#00ff00", Radius: 50, Opacity: 100}}))
	want("contour autour de la photo", 0.5, 0.02, "vert")
	want("coin arrondi", 0.01, 0.02, "autre")
	want("photo dans le contour", 0.3, 0.5, "rouge")
	must(o.Change(ctx, scene, cam.ID, ItemChange{Decor: &noDecor}))
	must(o.Change(ctx, scene, cam.ID, ItemChange{Rect: &Rect{0.5, 0.5, 0.5, 0.5}}))
	want("photo déplacée", 0.55, 0.75, "rouge")
	want("ancienne place", 0.1, 0.5, "autre")

	// Derrière le jeu, puis de nouveau devant ; cachée avec la webcam.
	must(o.Change(ctx, scene, cam.ID, ItemChange{Move: -1}))
	want("derrière le jeu", 0.55, 0.75, "autre")
	must(o.Change(ctx, scene, cam.ID, ItemChange{Move: 1}))
	want("devant le jeu", 0.55, 0.75, "rouge")
	off, on := false, true
	must(o.Change(ctx, scene, cam.ID, ItemChange{Visible: &off}))
	want("cachée", 0.55, 0.75, "autre")
	must(o.Change(ctx, scene, cam.ID, ItemChange{Visible: &on}))
	want("montrée", 0.55, 0.75, "rouge")

	// Déplacée dans OBS : la photo la rejoint à la lecture suivante.
	must(o.Request(ctx, "SetSceneItemTransform", map[string]any{"sceneName": scene, "sceneItemId": cam.ID, "sceneItemTransform": map[string]any{"positionX": 0, "positionY": 0}}, nil))
	items()
	want("déplacée dans OBS", 0.05, 0.25, "rouge")

	set(BehindChange{Off: true})
	want("fond remis", 0.05, 0.25, "vert")
	if raw, _ := o.sceneItems(ctx, scene); len(raw) != 2 {
		t.Errorf("il reste %d éléments", len(raw))
	}
	if left, _ := os.ReadDir(o.decorDir); len(left) > 0 {
		t.Errorf("images laissées : %v", left)
	}
	if err := o.cut(ctx, cam.Name, Behind{Method: "nvidia"}, nil); err == nil {
		t.Error("un filtre absent doit être refusé")
	}
	set(BehindChange{Behind: greenScreen, file: save(filepath.Join(o.decorDir, "photo.png"), red, red)})
	must(o.RemoveItem(ctx, scene, cam.ID))
	if raw, _ := o.sceneItems(ctx, scene); len(raw) != 1 {
		t.Errorf("webcam retirée : il reste %d éléments", len(raw))
	}
}
