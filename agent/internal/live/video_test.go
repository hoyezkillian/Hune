package live

import (
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestVirtualCameraIsOnlyStoppedWhenHuneStartedIt(t *testing.T) {
	streaming := false
	srv := fakeOBS(t, "", &streaming)
	defer srv.Close()
	ctx := t.Context()
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{})
	m.obs = NewOBS(strings.TrimPrefix(srv.URL, "http://"), "")
	defer m.obs.Close()
	active := func() bool {
		t.Helper()
		var v struct {
			Active bool `json:"outputActive"`
		}
		if err := m.obs.Request(ctx, "GetVirtualCamStatus", nil, &v); err != nil {
			t.Fatal(err)
		}
		return v.Active
	}
	watch := func() bool {
		t.Helper()
		busy, err := m.watchVideo(ctx)
		if err != nil {
			t.Fatal(err)
		}
		return busy
	}

	if watch() || !active() {
		t.Fatal("la caméra devrait être allumée")
	}
	watch() // déjà allumée, mais toujours par Hune
	if m.checkVideo(ctx); !active() {
		t.Fatal("éteinte alors qu'une page regarde")
	}
	m.video.seen = time.Now().Add(-2 * videoIdle)
	if m.checkVideo(ctx); active() {
		t.Fatal("encore allumée sans personne devant")
	}

	// Allumée par l'utilisateur (pour Discord, par exemple) : Hune n'y touche pas.
	if err := m.obs.Request(ctx, "StartVirtualCam", nil, nil); err != nil {
		t.Fatal(err)
	}
	watch()
	m.video.seen = time.Now().Add(-2 * videoIdle)
	if m.checkVideo(ctx); !active() {
		t.Fatal("la caméra de l'utilisateur a été éteinte")
	}
	_ = m.obs.Request(ctx, "StopVirtualCam", nil, nil)

	watch()
	m.busyUntil = time.Now().Add(time.Minute) // OBS peine en plein live
	if !watch() || active() {
		t.Fatal("la vidéo devrait laisser la place au live")
	}
}
