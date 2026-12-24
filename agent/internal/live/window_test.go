package live

import (
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestOBSIsNeverClosedDuringALive(t *testing.T) {
	streaming := true
	srv := fakeOBS(t, "", &streaming)
	defer srv.Close()
	m := New(filepath.Join(t.TempDir(), "live.json"), Deps{})
	m.obs = NewOBS(strings.TrimPrefix(srv.URL, "http://"), "")
	defer m.obs.Close()
	if m.canQuit(t.Context()) == nil {
		t.Fatal("fermer OBS couperait le live")
	}
	streaming = false
	if err := m.canQuit(t.Context()); err != nil {
		t.Fatal(err)
	}
	m.obs.Rest(time.Minute)
	if m.canQuit(t.Context()) == nil {
		t.Fatal("aucune connexion attendue pendant qu’OBS se ferme")
	}
	m.obs = NewOBS("127.0.0.1:1", "")
	if m.canQuit(t.Context()) == nil {
		t.Fatal("sans réponse d’OBS, on ne ferme pas")
	}
}
