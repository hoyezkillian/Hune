package twitch

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func TestParseMessage(t *testing.T) {
	m, ok := parseIRC(`@badges=moderator/1,subscriber/6;color=#FF69B4;display-name=Léa\sGG;emotes=25:3-7/1902:9-13;id=abc;tmi-sent-ts=1797700000123 :lea_gg!lea_gg@lea_gg.tmi.twitch.tv PRIVMSG #keywoz :é👍 Kappa Keepo : bien`).message()
	if !ok || m.ID != "abc" || m.Login != "lea_gg" || m.Name != "Léa GG" || m.Color != "#FF69B4" || m.Time.UnixMilli() != 1797700000123 || m.EmoteOnly {
		t.Fatalf("%+v", m)
	}
	if !reflect.DeepEqual(m.Badges, []string{"moderator", "subscriber"}) {
		t.Fatal(m.Badges)
	}
	want := []ChatPart{{Text: "é👍 "}, {Text: "Kappa", Emote: "25"}, {Text: " "}, {Text: "Keepo", Emote: "1902"}, {Text: " : bien"}}
	if !reflect.DeepEqual(m.Parts, want) {
		t.Fatalf("%+v", m.Parts)
	}
}

func TestSplitEmotes(t *testing.T) {
	if _, only := splitEmotes("Kappa Kappa", "25:0-4,6-10"); !only {
		t.Fatal("que des emotes")
	}
	// Des places fausses ne doivent ni planter ni laisser passer un identifiant bizarre.
	for _, places := range []string{"25:0-99", "25:4-2", "25:-1-3", "a.b:0-1", "25", "::"} {
		if parts, only := splitEmotes("salut", places); only || !reflect.DeepEqual(parts, []ChatPart{{Text: "salut"}}) {
			t.Fatalf("%s : %+v", places, parts)
		}
	}
}

func TestActionAndNotices(t *testing.T) {
	m, _ := parseIRC("@id=1 :bob!b@b PRIVMSG #k :\x01ACTION danse\x01").message()
	if !m.Action || m.Text != "danse" {
		t.Fatalf("%+v", m)
	}
	for line, want := range map[string]string{
		`msg-id=resub;msg-param-cumulative-months=7`:                             "se réabonne (7 mois)",
		`msg-id=raid;msg-param-viewerCount=42`:                                   "arrive en raid avec 42 personnes",
		`msg-id=subgift;msg-param-recipient-display-name=Zoé`:                    "offre un abonnement à Zoé",
		`msg-id=viewermilestone;system-msg=Bob\swatched\s5\sstreams`:             "Bob watched 5 streams",
		`msg-id=subgift;msg-param-community-gift-id=9;msg-param-recipient-x=Zoé`: "",
	} {
		m, ok := parseIRC("@id=1;login=bob;" + line + " :tmi.twitch.tv USERNOTICE #k").message()
		if m.Notice != want || ok != (want != "") || m.Login != "bob" {
			t.Fatalf("%s : %+v", line, m)
		}
	}
}

// Un faux serveur Twitch : connexion, messages, modération, coupure puis reconnexion.
func TestChatFollowsChannel(t *testing.T) {
	joined, send := make(chan string, 4), make(chan string)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		defer c.CloseNow()
		for {
			_, b, err := c.Read(r.Context())
			if err != nil {
				return
			}
			line := strings.TrimSpace(string(b))
			if strings.HasPrefix(line, "PASS") {
				t.Error("aucun jeton ne doit partir")
			}
			if ch, ok := strings.CutPrefix(line, "JOIN #"); ok {
				joined <- ch
				_ = c.Write(r.Context(), websocket.MessageText, []byte("@room-id=1 :tmi.twitch.tv ROOMSTATE #"+ch+"\r\n"))
				break
			}
		}
		gone := c.CloseRead(r.Context())
		for {
			select {
			case <-gone.Done():
				return
			case l := <-send:
				_ = c.Write(gone, websocket.MessageText, []byte(l+"\r\n"))
			}
		}
	}))
	defer srv.Close()

	c := newChat()
	c.url = "ws" + strings.TrimPrefix(srv.URL, "http")
	c.setChannel("Keywoz")
	heard := make(chan ChatMessage, 10)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go c.run(ctx, func(m ChatMessage) { heard <- m })

	until := func(what string, ok func(ChatView) bool) {
		t.Helper()
		wait, stop := context.WithTimeout(ctx, 5*time.Second)
		defer stop()
		v := c.wait(wait, 0)
		for !ok(v) {
			if wait.Err() != nil {
				t.Fatalf("%s : %+v", what, v)
			}
			v = c.wait(wait, v.Version)
		}
	}
	if ch := <-joined; ch != "keywoz" {
		t.Fatal(ch)
	}
	until("connecté", func(v ChatView) bool { return v.Connected })
	send <- "@id=1 :lea!l@l PRIVMSG #keywoz :salut\r\n@id=2 :bob!b@b PRIVMSG #keywoz :pub"
	if a, b := <-heard, <-heard; a.Text != "salut" || b.Login != "bob" {
		t.Fatal(a, b)
	}
	send <- "@ban-duration=600 :tmi.twitch.tv CLEARCHAT #keywoz :bob"
	until("bob exclu", func(v ChatView) bool { return len(v.Messages) == 1 && v.Messages[0].Login == "lea" })

	send <- ":tmi.twitch.tv RECONNECT"
	if ch := <-joined; ch != "keywoz" {
		t.Fatal(ch)
	}
	until("messages gardés", func(v ChatView) bool { return v.Connected && len(v.Messages) == 1 })

	c.setChannel("autre")
	if ch := <-joined; ch != "autre" {
		t.Fatal(ch)
	}
	until("nouveau chat vide", func(v ChatView) bool { return v.Connected && v.Channel == "autre" && len(v.Messages) == 0 })
}

// Essai sur le vrai Twitch, à la demande : HUNE_TEST_TWITCH_CHAT=<chaîne> go test ./internal/twitch -run RealChat -v
func TestRealChat(t *testing.T) {
	channel := os.Getenv("HUNE_TEST_TWITCH_CHAT")
	if channel == "" {
		t.Skip("HUNE_TEST_TWITCH_CHAT absent")
	}
	c := newChat()
	c.setChannel(channel)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	count, emotes := 0, 0
	c.run(ctx, func(m ChatMessage) {
		count++
		for _, p := range m.Parts {
			if p.Emote != "" {
				emotes++
			}
		}
		if m.ID == "" || m.Login == "" || time.Since(m.Time).Abs() > time.Minute {
			t.Errorf("message mal lu : %+v", m)
		}
	})
	t.Logf("%d messages, %d emotes", count, emotes)
	if c.wait(context.Background(), 0).Channel != channel || count == 0 {
		t.Fatal("aucun message : la chaîne est-elle en direct ?")
	}
}
