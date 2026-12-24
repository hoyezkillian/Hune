package live

import (
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Une touche frôlée ne met pas en direct et ne coupe pas le live : il faut deux appuis rapprochés.
func TestStreamNeedsTwoPresses(t *testing.T) {
	streaming := false
	srv := fakeOBS(t, "", &streaming)
	defer srv.Close()
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{})
	m.obs = NewOBS(strings.TrimPrefix(srv.URL, "http://"), "")
	defer m.obs.Close()
	press := func() string {
		t.Helper()
		msg, handled, err := m.RunQuick(t.Context(), "live:stream")
		if err != nil || !handled {
			t.Fatal(handled, err)
		}
		return msg
	}
	if press(); streaming {
		t.Fatal("en direct dès le premier appui")
	}
	m.quick.armed = time.Now().Add(-armedFor) // trop tard : c'est de nouveau un premier appui
	if press(); streaming {
		t.Fatal("en direct après deux appuis éloignés")
	}
	if msg := press(); !streaming || msg != "lancé" {
		t.Fatalf("%v %q", streaming, msg)
	}
	if msg := press(); msg != "appuie encore une fois pour arrêter le live" {
		t.Fatal(msg)
	}
	if msg := press(); msg != "arrêté" {
		t.Fatal(msg)
	}
	if _, handled, _ := m.RunQuick(t.Context(), "mode:game"); handled {
		t.Fatal("les modes ne concernent pas OBS")
	}
}

func TestPreviewSlowsDownOnlyWhenTheLiveSuffers(t *testing.T) {
	at := func(streaming bool, skipped, total int) *OBSStats {
		return &OBSStats{Streaming: streaming, RenderSkipped: skipped, RenderTotal: total}
	}
	for _, c := range []struct {
		before, after *OBSStats
		want          bool
	}{
		{nil, at(true, 50, 300), false},
		{at(true, 500, 1000), at(true, 500, 1300), false}, // de vieux ratés ne comptent pas
		{at(true, 500, 1000), at(true, 520, 1300), true},
		{at(false, 0, 1000), at(false, 90, 1300), false}, // hors live, personne ne le voit
		{at(true, 500, 1000), at(true, 0, 10), false},    // OBS relancé
	} {
		if got := struggling(c.before, c.after); got != c.want {
			t.Errorf("%+v → %+v : %v", c.before, c.after, got)
		}
	}
}
