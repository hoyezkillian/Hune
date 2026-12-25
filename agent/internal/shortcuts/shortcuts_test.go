package shortcuts

import (
	"archive/zip"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestParseCombo(t *testing.T) {
	for s, want := range map[string]Combo{
		"Ctrl+Shift+1":     {modCtrl | modShift, '1'},
		"Ctrl+Alt+M":       {modCtrl | modAlt, 'M'},
		"F13":              {0, 0x7C},
		"Num4":             {0, 0x64},
		"Alt+PageUp":       {modAlt, 0x21},
		"Ctrl+Alt+Shift+2": {modCtrl | modAlt | modShift, '2'},
	} {
		if got, err := ParseCombo(s); err != nil || got != want {
			t.Errorf("%s : %+v %v", s, got, err)
		}
	}
	for _, s := range []string{
		"", "A", "Shift+A", "Space", "Ctrl+", "Ctrl", "F12", "Ctrl+F12", "F25", "F01", "Ctrl+C", "Alt+F4", "Ctrl+é", "Shift+Ctrl+1", "Win+A", "Shift+Num1",
		"Ctrl+Alt+0", "Ctrl+Alt+E", // AltGr : @ et € sur un clavier français
	} {
		if c, err := ParseCombo(s); err == nil {
			t.Errorf("%q accepté : %+v", s, c)
		}
	}
}

type fakeSource struct {
	names []string
	ran   []string
}

func (f *fakeSource) Actions(context.Context) []Action {
	var out []Action
	for _, n := range f.names {
		out = append(out, Action{ID: "scene:" + n, Group: "scene", Label: n})
	}
	return out
}

func (f *fakeSource) Run(_ context.Context, id string) (string, bool, error) {
	name, ok := strings.CutPrefix(id, "scene:")
	if !ok {
		return "", false, nil
	}
	f.ran = append(f.ran, name)
	if !slices.Contains(f.names, name) {
		return "", true, errors.New("disparue")
	}
	return "affichée", true, nil
}

type fakeKeyboard struct{ set []Combo }

func (k *fakeKeyboard) Set(c []Combo) map[Combo]error {
	k.set = c
	failed := map[Combo]error{}
	for _, x := range c {
		if x.VK == 0x78 { // F9
			failed[x] = errors.New("prise")
		}
	}
	return failed
}

func newTest(t *testing.T, src Source) (*Module, *fakeKeyboard, string) {
	dir := t.TempDir()
	m := New(filepath.Join(dir, "shortcuts.json"), filepath.Join(dir, "deck.json"), "http://127.0.0.1:8484", src)
	kb := &fakeKeyboard{}
	m.kb = kb
	return m, kb, dir
}

func TestKeysAreSavedCheckedAndRenamed(t *testing.T) {
	ctx := t.Context()
	src := &fakeSource{names: []string{"Jeu", "Pause"}}
	m, kb, dir := newTest(t, src)
	set := func(id, keys string) error { return m.SetKeys(ctx, map[string]string{id: keys}) }

	if err := set("scene:Jeu", "F13"); err != nil || len(kb.set) != 1 {
		t.Fatalf("%v %v", err, kb.set)
	}
	if err := set("scene:Pause", "F13"); err == nil || !strings.Contains(err.Error(), "Jeu") {
		t.Fatalf("touche en double : %v", err)
	}
	if set("scene:Inconnue", "F14") == nil || set("scene:Pause", "A") == nil {
		t.Fatal("raccourci invalide accepté")
	}
	// Échanger deux raccourcis d'un coup
	if err := m.SetKeys(ctx, map[string]string{"scene:Jeu": "F9", "scene:Pause": "F13"}); err != nil {
		t.Fatal(err)
	}
	if rows := m.Overview(ctx).Actions; rows[0].Error != "prise" || rows[1].Error != "" || rows[1].Keys != "F13" {
		t.Fatalf("%+v", rows)
	}

	m.Pause(true)
	if len(kb.set) != 0 {
		t.Fatal("les raccourcis devraient être coupés")
	}
	m.Pause(false)
	if len(kb.set) != 2 {
		t.Fatal("les raccourcis devraient être revenus")
	}

	src.names = []string{"Jeu"} // OBS n'a plus « Pause »
	if rows := m.Overview(ctx).Actions; len(rows) != 2 || !rows[1].Missing || rows[1].Label != "Pause" {
		t.Fatalf("%+v", rows)
	}
	m.Rename("scene:Pause", "scene:Café")
	src.names = []string{"Jeu", "Café"}

	again := New(filepath.Join(dir, "shortcuts.json"), filepath.Join(dir, "deck.json"), "http://127.0.0.1:8484", src)
	if rows := again.Overview(ctx).Actions; len(rows) != 2 || rows[1].Keys != "F13" || rows[1].Missing {
		t.Fatalf("après relance : %+v", rows)
	}
	if again.deck.key != m.deck.key {
		t.Fatal("la clé du Stream Deck a changé")
	}
	// Renommer puis revenir : l'ancien nom ne doit pas tourner en rond
	again.Rename("scene:Café", "scene:Pause")
	if got := again.data.Renamed; got["scene:Pause"] != "" || got["scene:Café"] != "scene:Pause" {
		t.Fatalf("%v", got)
	}
}

func TestDeckNeedsItsKey(t *testing.T) {
	src := &fakeSource{names: []string{"Jeu"}}
	m, _, _ := newTest(t, src)
	mux := http.NewServeMux()
	m.PublicRoutes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	call := func(method, path, key, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-Hune-Deck", key)
		r.Header.Set("X-Hune-Deck-Version", pluginVersion())
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	for _, key := range []string{"", "faux"} {
		if call("GET", "/api/deck", key, "").Code != 401 || call("POST", "/api/deck/press", key, `{"action":"scene:Jeu"}`).Code != 401 {
			t.Fatal("route ouverte sans la clé")
		}
	}
	if len(src.ran) != 0 || m.deck.status().Connected {
		t.Fatal("une demande refusée a eu un effet")
	}
	var got struct{ Actions []Action }
	if err := json.Unmarshal(call("GET", "/api/deck", m.deck.key, "").Body.Bytes(), &got); err != nil || len(got.Actions) != 1 {
		t.Fatalf("%v %+v", err, got)
	}
	if w := call("POST", "/api/deck/press", m.deck.key, `{"action":"scene:Jeu"}`); w.Code != 200 || src.ran[0] != "Jeu" {
		t.Fatalf("%d %v", w.Code, src.ran)
	}
	if call("POST", "/api/deck/press", m.deck.key, `{"action":"autre"}`).Code == 200 {
		t.Fatal("action inconnue acceptée")
	}
	if st := m.deck.status(); !st.Connected || st.Outdated {
		t.Fatalf("%+v", st)
	}
}

func TestPluginPackage(t *testing.T) {
	path := filepath.Join(t.TempDir(), "Hune.streamDeckPlugin")
	if err := pack(path); err != nil {
		t.Fatal(err)
	}
	z, err := zip.OpenReader(path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	var names []string
	for _, f := range z.File {
		names = append(names, f.Name)
	}
	for _, want := range []string{"manifest.json", "plugin.mjs", "draw.mjs", "choose.html", "choose.js", "fr.json", "imgs/key.svg", "imgs/plugin@2x.png"} {
		if !slices.Contains(names, pluginDir+"/"+want) {
			t.Errorf("%s absent de %v", want, names)
		}
	}
	// Le plugin annonce sa version à Hune : elle doit suivre celle du manifeste.
	js, _ := os.ReadFile("plugin/" + pluginDir + "/plugin.mjs")
	if !strings.Contains(string(js), "VERSION = '"+pluginVersion()+"'") {
		t.Error("versions différentes dans plugin.mjs et manifest.json")
	}
}
