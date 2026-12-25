package mixer

import (
	"reflect"
	"testing"
)

func TestGroup(t *testing.T) {
	got := group([]track{
		{id: SystemID, name: "Sons de Windows", volume: 1},
		{id: "spotify", name: "Spotify", volume: 0.5, active: true},
		{id: "chrome", name: "Google Chrome", volume: 0.2, muted: true},
		{id: "chrome", name: "Google Chrome", volume: 0.804},
		{id: "hune", name: "Hune", volume: 1},
		{id: "", name: "?", volume: 1},
	})
	want := []App{
		{ID: "chrome", Name: "Google Chrome", Volume: 80},
		{ID: "spotify", Name: "Spotify", Volume: 50, Active: true},
		{ID: SystemID, Name: "Sons de Windows", Volume: 100},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
}

func TestNames(t *testing.T) {
	if got := programOf(`C:\Jeux\Hades II\Hades2.EXE`); got != "hades2" {
		t.Error(got)
	}
	id := `{0.0.0.00000000}.{abc}|\Device\HarddiskVolume3\Jeux\Hades.exe%b{00000000-0000-0000-0000-000000000000}`
	if got := programOf(pathInSession(id)); got != "hades" {
		t.Error(got)
	}
	if pathInSession("{abc}|#%b{0}") != "" || pathInSession("rien") != "" {
		t.Error("un identifiant sans programme doit rester vide")
	}
	if scalar(150) != 1 || scalar(-3) != 0 || percent(0.335) != 34 {
		t.Error("volume hors limites")
	}
}
