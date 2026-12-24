package clips

import (
	"context"
	"fmt"
	"math/rand"
	"path/filepath"
	"testing"
	"time"
)

var t0 = time.Date(2026, 12, 24, 20, 0, 3, 0, time.UTC)

func TestRead(t *testing.T) {
	cases := []struct {
		user, text string
		ok         bool
		want       mood
	}{
		{"lea", "MDRRR", true, mood{laugh: true}},
		{"lea", "ptdrrr le saut", true, mood{laugh: true}},
		{"lea", "keywozLUL keywozLUL", true, mood{laugh: true}},
		{"lea", "hahaha", true, mood{laugh: true}},
		{"lea", "GG !", true, mood{hype: true}},
		{"lea", "PogChamp", true, mood{hype: true}},
		{"lea", "???", true, mood{surprise: true}},
		{"lea", "nooooon", true, mood{surprise: true}},
		{"lea", "clip !!", true, mood{clip: true, surprise: true}},
		{"lea", "!clip", true, mood{clip: true}},
		{"lea", "!!!", true, mood{surprise: true}},
		{"lea", "tu joues sur quoi comme écran", true, mood{}},
		{"lea", "il fait beau", true, mood{}},
		{"lea", "!uptime", false, mood{}},
		{"lea", "salut tout le monde", false, mood{}},
		{"Nightbot", "gg", false, mood{}},
		{"lea", "  ", false, mood{}},
	}
	for _, c := range cases {
		if got, ok := read(c.user, c.text); ok != c.ok || got != c.want {
			t.Errorf("read(%q) = %+v, %v ; attendu %+v, %v", c.text, got, ok, c.want, c.ok)
		}
	}
}

func newModule(t *testing.T, src ...Source) *Module {
	t.Helper()
	m, err := New(filepath.Join(t.TempDir(), "clips.db"), Deps{Sources: func(context.Context) []Source { return src }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { m.db.Close() })
	return m
}

func say(m *Module, sec float64, user, text string) {
	m.Record(t0.Add(time.Duration(sec*1000)*time.Millisecond), user, text)
}

func get(t *testing.T, m *Module) Overview {
	t.Helper()
	ov, err := m.Overview(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	return ov
}

// Petit chat : deux messages par minute, puis cinq personnes rient en 12 s.
func TestSmallChat(t *testing.T) {
	m := newModule(t, Source{ID: "twitch/1", Start: t0, Duration: 3600})
	for s := 0; s < 3600; s += 30 {
		say(m, float64(s), fmt.Sprint("u", s%4), "ok et du coup")
	}
	for i := 0; i < 5; i++ {
		say(m, 1800+float64(i)*3, fmt.Sprint("v", i), "mdr")
	}
	ov := get(t, m)
	if len(ov.Lives) != 1 || len(ov.Lives[0].Clips) != 1 {
		t.Fatalf("un clip attendu : %+v", ov)
	}
	c := ov.Lives[0].Clips[0]
	if c.Kind != "laugh" || c.Start > 1785 || c.Start < 1760 || c.End < 1810 || c.End > 1835 {
		t.Errorf("clip mal placé : %+v", c)
	}
}

// Une seule personne qui inonde le chat, ou les bonjours du début, ne font pas un clip.
func TestNoFalseMoments(t *testing.T) {
	m := newModule(t, Source{ID: "twitch/1", Start: t0, Duration: 3600})
	for i := 0; i < 15; i++ {
		say(m, 1500+float64(i), "spammeur", "mdr")
		say(m, 40+float64(i), fmt.Sprint("n", i), "content d'être là")
		say(m, 900+float64(i), fmt.Sprint("r", i), "salut !")
	}
	if ov := get(t, m); len(ov.Lives) != 0 || ov.Checked != 1 || !ov.Heard {
		t.Fatalf("aucun clip attendu : %+v", ov)
	}
}

func TestClipRequest(t *testing.T) {
	m := newModule(t, Source{ID: "twitch/1", Start: t0, Duration: 3600})
	say(m, 2000, "a", "clip ça")
	say(m, 2004, "b", "propre")
	ov := get(t, m)
	if len(ov.Lives) != 1 || ov.Lives[0].Clips[0].Kind != "clip" {
		t.Fatalf("clip demandé attendu : %+v", ov)
	}
}

// Gros chat bruité (un message par seconde au hasard) : les trois vrais pics sortent en tête,
// et le bruit seul n'en propose presque jamais.
func TestBusyChat(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	b := map[int64]counts{}
	first := t0.Unix() / bucketSec * bucketSec
	n := 3 * 3600 / bucketSec
	noise := 0
	for i := 0; i < n; i++ {
		v := 0
		for k := 0; k < 50; k++ {
			if rng.Float64() < 0.1 {
				v++
			}
		}
		b[first+int64(i)*bucketSec] = counts{Messages: v, Voices: v}
	}
	noise = len(detect(b, t0, 3*3600))
	if noise > 1 {
		t.Errorf("%d clips dans du bruit", noise)
	}
	peaks := []int{2000, 5000, 9000}
	for _, p := range peaks {
		for k := 0; k < 4; k++ {
			b[first+int64(p/bucketSec+k)*bucketSec] = counts{Messages: 25, Voices: 20, Hype: 15}
		}
	}
	got := detect(b, t0, 3*3600)
	if len(got) < 3 {
		t.Fatalf("trois pics attendus : %+v", got)
	}
	for _, c := range got[:3] {
		ok := false
		for _, p := range peaks {
			ok = ok || (c.Peak >= float64(p-10) && c.Peak <= float64(p+10) && c.Start < float64(p) && c.End > float64(p+10))
		}
		if !ok || c.Kind != "hype" || c.End-c.Start > maxClipSec || c.End-c.Start < minClipSec {
			t.Errorf("pic inattendu : %+v", c)
		}
	}
}

func TestOverview(t *testing.T) {
	burst := func(m *Module) {
		for i := 0; i < 6; i++ {
			say(m, 1800+float64(i)*2, fmt.Sprint("v", i), "gg")
		}
	}
	vod := Source{ID: "twitch/1", Start: t0, Duration: 3600}
	m := newModule(t, vod, Source{ID: "rec/x.mkv", Start: t0.Add(-time.Minute), Duration: 3700})
	burst(m)
	ov := get(t, m)
	if len(ov.Lives) != 1 || ov.Lives[0].ID != "twitch/1" {
		t.Fatalf("la rediffusion passe avant l'enregistrement : %+v", ov.Lives)
	}
	// relu après écriture : mêmes identifiants, donc un clip écarté le reste
	id := ov.Lives[0].Clips[0].ID
	if _, err := m.db.Exec(`INSERT INTO dismissed (id) VALUES (?)`, id); err != nil {
		t.Fatal(err)
	}
	if ov = get(t, m); len(ov.Lives) != 0 {
		t.Errorf("clip écarté encore proposé : %+v", ov.Lives)
	}

	// Live en cours : sa rediffusion attend la fin.
	now := Source{ID: "twitch/2", Start: time.Now().Add(-time.Hour), Duration: 3600}
	m = newModule(t, now)
	for i := 0; i < 6; i++ {
		m.Record(now.Start.Add(30*time.Minute+time.Duration(i)*time.Second), fmt.Sprint("v", i), "gg")
	}
	m.deps.OnAir = func() bool { return true }
	if ov = get(t, m); len(ov.Lives) != 0 || !ov.OnAir {
		t.Errorf("rien pendant le live : %+v", ov)
	}
	m.deps.OnAir = func() bool { return false }
	if ov = get(t, m); len(ov.Lives) != 1 {
		t.Errorf("clip attendu après le live : %+v", ov)
	}
}
