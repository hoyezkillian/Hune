package live

import (
	"encoding/base64"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Essai avec un vrai OBS, ouvert sur une collection de scènes vide :
// HUNE_TEST_OBS=127.0.0.1:4455 HUNE_TEST_OBS_PASSWORD=… go test ./internal/live -run RealOBS -v
func TestScenesWithRealOBS(t *testing.T) {
	addr := os.Getenv("HUNE_TEST_OBS")
	if addr == "" {
		t.Skip("HUNE_TEST_OBS non réglé")
	}
	ctx := t.Context()
	o := NewOBS(addr, os.Getenv("HUNE_TEST_OBS_PASSWORD"))
	defer o.Close()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	state := func() OBSState {
		t.Helper()
		st, err := o.State(ctx)
		must(err)
		return st
	}
	find := func(scene string, id int) *SceneItem {
		for _, s := range state().Scenes {
			for i := range s.Items {
				if s.Name == scene && s.Items[i].ID == id {
					return &s.Items[i]
				}
			}
		}
		t.Fatalf("élément %d absent de %s", id, scene)
		return nil
	}

	st := state()
	t.Logf("%dx%d scènes %+v sons %+v transitions %v genres %v", st.Width, st.Height, st.Scenes, st.Sounds, st.Transitions, st.Kinds)
	first := st.Current

	soon, warn, err := o.CreateScene(ctx, "soon", "")
	must(err)
	again, _, err := o.CreateScene(ctx, "soon", "")
	must(err)
	screen, warnScreen, err := o.CreateScene(ctx, "screen", "Essai écran")
	must(err)
	t.Log(soon, warn, again, screen, warnScreen)
	if again != soon+" 2" {
		t.Fatalf("nom en double : %q", again)
	}
	if state().Current != first {
		t.Fatal("créer une scène ne doit rien changer à l'antenne")
	}

	a, err := o.Add(ctx, screen, NewItem{Kind: "text", Text: "Bonjour"})
	must(err)
	time.Sleep(500 * time.Millisecond) // OBS dessine le texte avant d'en connaître la taille
	want := Rect{0.7, 0.05, 0.25, 0.2}
	must(o.Change(ctx, screen, a.ID, ItemChange{Rect: &want}))
	it := find(screen, a.ID)
	t.Logf("texte : %+v rect %+v", *it, *it.Rect)
	if it.Rect.X < want.X-0.001 || it.Rect.X+it.Rect.W > want.X+want.W+0.001 || math.Abs(it.Rect.X+it.Rect.W-want.X-want.W) > 0.002 {
		t.Fatalf("le texte doit se coller à droite de son cadre : %+v", *it.Rect)
	}
	// Reposer un élément exactement là où il est ne doit pas le bouger.
	at := *it.Rect
	must(o.Change(ctx, screen, a.ID, ItemChange{Rect: &at}))
	if got := *find(screen, a.ID).Rect; math.Abs(got.X-at.X)+math.Abs(got.Y-at.Y)+math.Abs(got.W-at.W)+math.Abs(got.H-at.H) > 0.002 {
		t.Fatalf("place instable : %+v puis %+v", at, got)
	}

	order := func() []int {
		for _, s := range state().Scenes {
			if s.Name == screen {
				ids := []int{}
				for _, i := range s.Items {
					ids = append(ids, i.ID)
				}
				return ids
			}
		}
		return nil
	}
	if order()[0] != a.ID {
		t.Fatal("le dernier ajouté est au premier plan")
	}
	must(o.Change(ctx, screen, a.ID, ItemChange{Move: -1}))
	if order()[0] == a.ID {
		t.Fatal("l'élément devait reculer")
	}
	must(o.Change(ctx, screen, a.ID, ItemChange{Move: 1}))
	off := false
	must(o.Change(ctx, screen, a.ID, ItemChange{Visible: &off}))
	if find(screen, a.ID).Visible {
		t.Fatal("l'élément devait être caché")
	}

	for _, s := range state().Scenes {
		for _, i := range s.Items {
			if i.Kind == "screen" || i.Kind == "text" {
				d, err := o.Detail(ctx, i.Name)
				must(err)
				t.Logf("%s / %s : %+v", s.Name, i.Name, d)
			}
		}
	}
	if win, err := o.Add(ctx, screen, NewItem{Kind: "window"}); err != nil {
		t.Logf("fenêtre : %v", err)
	} else {
		d, err := o.Detail(ctx, win.Name)
		must(err)
		if !win.NeedsChoice || find(screen, win.ID).Visible {
			t.Fatal("une fenêtre reste cachée tant qu'on ne l'a pas choisie")
		}
		on := true
		must(o.Change(ctx, screen, win.ID, ItemChange{Choice: d.Choices[0].Value, Visible: &on}))
		d, _ = o.Detail(ctx, win.Name)
		t.Logf("fenêtres : %+v", d.Choices)
	}

	must(o.Request(ctx, "SetCurrentProgramScene", map[string]any{"sceneName": screen}, nil))
	if state().Current != screen {
		t.Fatal("la scène affichée n'a pas changé")
	}
	red := "#e5735f"
	must(o.Change(ctx, screen, a.ID, ItemChange{Color: &red}))
	if d, err := o.Detail(ctx, a.Name); err != nil || d.Color != red {
		t.Fatalf("couleur du texte : %q %v", d.Color, err)
	}
	for _, s := range state().Sounds {
		d, err := o.Detail(ctx, s.Name)
		must(err)
		t.Logf("%s : %+v", s.Name, d)
		if len(d.Choices) > 0 {
			must(o.Choose(ctx, s.Name, d.Choices[len(d.Choices)-1].Value))
		}
	}
	if dir := os.Getenv("HUNE_TEST_SHOTS"); dir != "" {
		for _, s := range []string{soon, screen} {
			img, err := o.Shot(ctx, s, 960)
			must(err)
			b, err := base64.StdEncoding.DecodeString(img[len("data:image/jpg;base64,"):])
			t.Log(img[:30], len(b), err)
			_ = os.WriteFile(filepath.Join(dir, s+".jpg"), b, 0o600)
		}
	}
	must(o.RemoveScene(ctx, screen)) // affichée, hors live : OBS passe d'abord à une autre
	if c := state().Current; c == screen || c == "" {
		t.Fatalf("scène affichée après suppression : %q", c)
	}
	must(o.Request(ctx, "SetCurrentProgramScene", map[string]any{"sceneName": first}, nil))
	for _, s := range []string{soon, again} {
		must(o.RemoveScene(ctx, s))
	}
}
