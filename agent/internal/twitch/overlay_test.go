package twitch

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func TestOverlay(t *testing.T) {
	dir := t.TempDir()
	m, err := New(filepath.Join(dir, "twitch.json"), filepath.Join(dir, "twitch.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.store.Close()
	if again := loadOverlay(filepath.Join(dir, "chat-obs.json")); again.key != m.ChatKey() || len(again.key) != 32 {
		t.Fatal("la clé doit rester la même d'un lancement à l'autre")
	}
	mux := http.NewServeMux()
	add := func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) }
	m.Routes(add)
	m.PublicRoutes(add)
	srv := httptest.NewServer(mux)
	defer srv.Close()

	for path, want := range map[string]int{"/chat-obs": 404, "/chat-obs?k=faux": 404, "/api/twitch/overlay?k=faux": 404, "/chat-obs?k=" + m.ChatKey(): 200} {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if res.StatusCode != want || want == 200 && strings.Contains(string(b), "__") {
			t.Fatalf("%s : %d", path, res.StatusCode)
		}
	}

	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	link := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/twitch/overlay?id=a1&k=" + m.ChatKey()
	if _, _, err := websocket.Dial(ctx, link, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"https://mechant.example"}}}); err == nil {
		t.Fatal("un autre site ne doit pas pouvoir lire le chat")
	}
	c, _, err := websocket.Dial(ctx, link, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	c.SetReadLimit(1 << 20)
	next := func() ChatView {
		t.Helper()
		_, b, err := c.Read(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var v ChatView
		_ = json.Unmarshal(b, &v)
		return v
	}
	if v := next(); len(v.Messages) != 0 || !m.ChatOpen("a1") || m.ChatOpen("b2") {
		t.Fatalf("%+v", v)
	}
	m.chat.update(func(v *ChatView) { v.Messages = append(v.Messages, ChatMessage{ID: "1", Name: "bob"}) })
	if v := next(); len(v.Messages) != 1 || v.Messages[0].Name != "bob" {
		t.Fatalf("%+v", v)
	}
	m.chat.showSamples(400 * time.Millisecond)
	if v := next(); len(v.Messages) != 5 {
		t.Fatalf("exemples : %+v", v)
	}
	if v := next(); len(v.Messages) != 1 {
		t.Fatalf("les exemples doivent partir seuls : %+v", v)
	}
	if m.chat.wait(ctx, 0).Messages[0].ID != "1" || len(m.chat.wait(ctx, 0).Messages) != 1 {
		t.Fatal("les exemples ne doivent jamais entrer dans le vrai chat")
	}
	c.CloseNow()
	for end := time.Now().Add(5 * time.Second); m.ChatOpen("a1"); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			t.Fatal("page fermée, encore comptée")
		}
	}
}
