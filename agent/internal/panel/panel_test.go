package panel

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestPlace(t *testing.T) {
	screen := area{-1920, 0, 0, 1080} // second écran, à gauche
	for _, c := range []struct{ x, y float64 }{{0, 0}, {1, 0}, {1, 1}, {0.5, 0.25}} {
		l, top := place(screen, 380, 500, 16, c.x, c.y)
		if l < -1904 || l+380 > -16 || top < 16 || top+500 > 1064 {
			t.Errorf("hors de l’écran : %v %d %d", c, l, top)
		}
		x, y := placeOf(screen, 380, 500, 16, l, top)
		if dx, dy := x-c.x, y-c.y; dx > 0.01 || dx < -0.01 || dy > 0.01 || dy < -0.01 {
			t.Errorf("%v relu %v %v", c, x, y)
		}
	}
	if x, y := placeOf(screen, 380, 500, 16, -1890, 900); x != 0 || y != 1 {
		t.Errorf("devrait se coller au coin : %v %v", x, y)
	}
	if l, top := place(area{0, 0, 300, 200}, 380, 500, 16, 1, 1); l != 16 || top != 16 {
		t.Errorf("écran trop petit : %d %d", l, top)
	}
}

type fakeWindow struct {
	got    []order
	broken bool
}

func (f *fakeWindow) Send(o order) error {
	if f.broken {
		return errors.New("fermée")
	}
	f.got = append(f.got, o)
	return nil
}
func (f *fakeWindow) Stop() {}

func TestModule(t *testing.T) {
	path := filepath.Join(t.TempDir(), "panel.json")
	m := New(path, "", "", func(context.Context) Stats { return Stats{} })
	var windows []*fakeWindow
	var say func(event)
	var end func()
	m.start = func(_ *pane, _ Settings, events func(event), done func()) (process, error) {
		w := &fakeWindow{}
		windows = append(windows, w)
		say, end = events, done
		return w, nil
	}
	if !Supported {
		if _, err := m.Toggle(); err == nil || m.Overview().Available {
			t.Fatal("ouvert ailleurs que sous Windows")
		}
	}
	toggle := func() string {
		t.Helper()
		was, err := m.send("toggle")
		if err != nil {
			t.Fatal(err)
		}
		return was
	}

	if _, err := m.send("close"); err != nil || len(windows) != 0 {
		t.Fatal("fermer ne doit rien lancer")
	}
	toggle()
	say(event{State: stateOpen})
	if toggle() != stateOpen || len(windows) != 1 || len(windows[0].got) != 2 {
		t.Fatalf("%+v", windows)
	}

	say(event{Place: &spot{Open: true, Box: Box{X: 0.25, Y: 7, W: 500, H: 700}}})
	no := false
	if err := m.Update(Change{Hidden: &no}); err != nil {
		t.Fatal(err)
	}
	if s := New(path, "", "", nil).s; s.X != 0.25 || s.Y != 1 || s.OpenW != 500 || s.OpenH != 700 || s.KeptW != width || s.KeptH != 0 || s.Hidden || !s.Keep {
		t.Fatalf("%+v", s)
	}

	// La fenêtre s'arrête : la suivante repart de zéro, et l'ancienne n'a plus rien à dire.
	old, oldEnd := say, end
	windows[0].broken = true
	toggle()
	if len(windows) != 2 || len(windows[1].got) != 1 {
		t.Fatalf("%+v", windows)
	}
	say(event{State: stateOpen})
	old(event{State: stateKept})
	oldEnd()
	if ov := m.Overview(); ov.State != stateOpen {
		t.Fatalf("%+v", ov)
	}
	// Elle s'arrête juste après l'ouverture : une neuve, une seule fois, avec un autre dossier.
	say(event{Error: "raté", Note: "raison"})
	end()
	if ov := m.Overview(); len(windows) != 3 || ov.Error != "" || !m.spare || windows[2].got[0].Do != "open" {
		t.Fatalf("%+v %+v", windows, ov)
	}
	say(event{Error: "raté", Note: "raison"})
	end()
	if ov := m.Overview(); len(windows) != 3 || ov.State != stateClosed || ov.Error != "raté" || ov.Detail != "raison" {
		t.Fatalf("%+v %+v", windows, ov)
	}
	if b, _ := os.ReadFile(strings.TrimSuffix(path, ".json") + ".log"); strings.Count(string(b), "raison") != 2 {
		t.Fatalf("journal : %s", b)
	}

	// Refermée par la personne, elle peut s'arrêter sans que rien ne revienne.
	toggle()
	say(event{State: stateOpen})
	say(event{State: stateClosed})
	end()
	if len(windows) != 4 {
		t.Fatalf("%+v", windows)
	}

	// Une phrase au micro qui ne s'affiche pas : une erreur, et on n'y pense plus.
	if _, err := m.send("voice"); err != nil {
		t.Fatal(err)
	}
	if err := m.waitShown(50 * time.Millisecond); err == nil {
		t.Fatal("pas affichée, et pas d’erreur")
	}
	if w := windows[4]; w.got[len(w.got)-1].Do != "close" || m.wish != "" {
		t.Fatalf("%+v", w)
	}
}

// Le chat séparé suit le panneau, dans sa propre fenêtre.
func TestSplitChat(t *testing.T) {
	m := New(filepath.Join(t.TempDir(), "panel.json"), "", "", nil)
	type pair struct {
		w   *fakeWindow
		say func(event)
	}
	got := map[bool]*pair{}
	m.start = func(p *pane, _ Settings, events func(event), _ func()) (process, error) {
		w := &fakeWindow{}
		got[p == &m.side] = &pair{w, events}
		return w, nil
	}
	last := func(side bool) string {
		for i := len(got[side].w.got) - 1; i >= 0; i-- {
			if o := got[side].w.got[i]; o.Do != "" {
				return o.Do
			}
		}
		return ""
	}
	if _, err := m.send("open"); err != nil {
		t.Fatal(err)
	}
	got[false].say(event{State: stateOpen})
	if got[true] != nil {
		t.Fatal("une seule fenêtre tant qu’on ne sépare pas")
	}
	yes, split := true, "split"
	if err := m.Update(Change{Cam: &yes, Layout: &split}); err != nil || last(true) != "keep" {
		t.Fatal(err, got)
	}
	got[true].say(event{State: stateKept})
	if _, err := m.send("arrange"); err != nil {
		t.Fatal(err)
	}
	got[false].say(event{State: stateArrange})
	if last(true) != "arrange" {
		t.Fatalf("%+v", got[true].w.got)
	}
	got[true].say(event{State: stateArrange})
	got[true].say(event{Place: &spot{Box: Box{X: 0, Y: 1, W: 300, H: 500}}})
	if m.s.Chat != (Box{X: 0, Y: 1, W: 300, H: 500}) || m.s.X != 1 {
		t.Fatalf("%+v", m.s)
	}
	got[false].say(event{State: stateKept})
	got[true].say(event{State: stateKept})
	no := false
	if err := m.Update(Change{Cam: &no}); err != nil || last(true) != "close" {
		t.Fatal(err, got[true].w.got)
	}
}

func TestSettings(t *testing.T) {
	s := defaults()
	yes, side, low := true, "right", 5
	if boxes := s.apply(Change{Cam: &yes, Layout: &side}); !boxes || s.OpenW != sideWidth || s.KeptW != sideWidth {
		t.Fatalf("côte à côte : %+v", s)
	}
	if boxes := s.apply(Change{Opacity: &low, Stats: &[]string{"ram", "x", "fps", "fps"}}); boxes || s.Opacity != minOpacity || len(s.Stats) != 2 || s.Stats[0] != "fps" {
		t.Fatalf("%+v", s)
	}
	s.X, s.KeptW, s.KeptH = 0.5, 900, 300
	if boxes := s.apply(Change{Reset: true}); !boxes || s.X != 1 || s.KeptW != sideWidth || s.KeptH != 0 || !s.Cam {
		t.Fatalf("remise à zéro : %+v", s)
	}
	bad := Settings{Look: "x", Opacity: 0, Layout: "x", Share: 9, OpenW: -4, KeptH: 3, Theme: Theme{Palette: "a;b", Tint: [2]string{"url(x)", ""}}}.clean()
	if bad.Look != "dark" || bad.Layout != "below" || bad.Share != 0.8 || bad.OpenW != minOpenW || bad.KeptH != minH || bad.Theme.Palette != "hune" || bad.Theme.Tint[0] != "#4da3ff" {
		t.Fatalf("%+v", bad)
	}
}

func TestReadLines(t *testing.T) {
	var got []event
	readLines(strings.NewReader("[WebView2] bavardage\n{\"state\":\"open\"}\n"), func(e event) { got = append(got, e) })
	if len(got) != 1 || got[0].State != stateOpen {
		t.Fatalf("%+v", got)
	}
}
