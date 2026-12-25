package transfer

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/sqlitedb"
)

const ideas = `CREATE TABLE IF NOT EXISTS ideas (id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at INTEGER NOT NULL)`

func put(t *testing.T, dir, name, content string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func get(t *testing.T, dir, name string) map[string]any {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil {
		t.Fatal(err)
	}
	return m
}

func exec(t *testing.T, dir, db string, queries ...string) {
	t.Helper()
	d, err := sqlitedb.Open(filepath.Join(dir, db), "SELECT 1")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	for _, q := range queries {
		if _, err := d.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
}

// Chaque secret contient « SECRET » : aucun ne doit rester lisible dans le fichier.
func oldPC(t *testing.T) string {
	dir := t.TempDir()
	put(t, dir, "config.json", `{"discordWebhook":"https://discord.com/api/webhooks/1/SECRETSECRETSECRET","phoneTopic":"SECRET-topic","phoneKinds":{"chat":true},"minSeverity":"warning"}`)
	put(t, dir, "twitch.json", `{"clientId":"abc","clientSecret":"SECRET","channel":"keywoz","user":{"accessToken":"SECRET","refreshToken":"SECRET","login":"keywoz"}}`)
	put(t, dir, "live.json", `{"settings":{"obsAddr":"localhost:4455","obsPassword":"SECRET","announce":true,"announceWebhook":"https://discord.com/api/webhooks/2/SECRETSECRETSECRET","announceText":"Go !"},"reports":[{"id":"r1"}]}`)
	put(t, dir, "gaming.json", `{"steamApiKey":"SECRET","steamId":"76561190000000000","youtubeApiKey":"SECRET","ai":{"kind":"mistral","baseUrl":"","apiKey":"SECRET","model":""}}`)
	put(t, dir, "publish.json", `{"youtube":{"clientId":"SECRET","refreshToken":"SECRET"}}`)
	put(t, dir, "tidy.json", `{"key":"SECRET","choices":{"steam":false},"stashes":[{"id":"SECRET"}]}`)
	put(t, dir, "shortcuts.json", `{"keys":{"scene:Pause":"Ctrl+F1"},"renamed":{}}`)
	put(t, dir, "auth.json", `{"passwordHash":"SECRET"}`)
	exec(t, dir, "twitch.db", ideas, `INSERT INTO ideas VALUES ('a', 'Speedrun', 1766600000), ('b', 'Quiz', 1766600001)`)
	return dir
}

func save(t *testing.T, dir, password string) (*File, string) {
	t.Helper()
	f, err := (&Module{Dir: dir, Version: "v1"}).Save(map[string]string{"hune-prefs": "{}"}, password)
	if err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	var back File // comme après un passage par le disque
	if err := decode(b, &back); err != nil {
		t.Fatal(err)
	}
	return &back, string(b)
}

func restore(t *testing.T, dir string, f *File, password string) *Result {
	t.Helper()
	if err := (&Module{Dir: dir}).prepare(f, password); err != nil {
		t.Fatal(err)
	}
	res := Apply(dir)
	if res == nil {
		t.Fatal("rien n'a été mis en place")
	}
	if Apply(dir) != nil {
		t.Fatal("la sauvegarde serait remise à chaque démarrage")
	}
	return res
}

func TestSecretsNeverReadable(t *testing.T) {
	dir := oldPC(t)
	for _, password := range []string{"", "un long mot de passe"} {
		f, text := save(t, dir, password)
		if strings.Contains(text, "SECRET") {
			t.Errorf("mot de passe %q : un secret est lisible dans %s", password, text)
		}
		if (f.Locked != nil) != (password != "") {
			t.Errorf("mot de passe %q : partie chiffrée = %v", password, f.Locked != nil)
		}
	}
}

func TestNewPCWithAccounts(t *testing.T) {
	old := oldPC(t)
	f, _ := save(t, old, "un long mot de passe")
	dir := t.TempDir()
	exec(t, dir, "twitch.db", ideas)
	if res := restore(t, dir, f, "un long mot de passe"); len(res.Skipped) != 0 {
		t.Errorf("laissé de côté : %v", res.Skipped)
	}
	for _, name := range []string{"config.json", "twitch.json", "live.json", "gaming.json", "publish.json", "shortcuts.json"} {
		if got, want := get(t, dir, name), get(t, old, name); !reflect.DeepEqual(got, want) {
			t.Errorf("%s :\n%v\nau lieu de\n%v", name, got, want)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "auth.json")); err == nil {
		t.Error("le mot de passe du dashboard ne doit pas voyager")
	}
	d, _ := openDB(dir, "twitch.db")
	defer d.Close()
	if list, err := readTable(d, "ideas"); err != nil || len(list) != 2 || list[0]["created_at"] != int64(1766600000) {
		t.Errorf("idées : %v %v", list, err)
	}
}

func TestWithoutAccountsKeepsThisPC(t *testing.T) {
	f, _ := save(t, oldPC(t), "")
	dir := t.TempDir()
	put(t, dir, "live.json", `{"settings":{"obsAddr":"localhost:4455","obsPassword":"ici","announceText":"Avant"},"reports":[{"id":"r0"}]}`)
	put(t, dir, "gaming.json", `{"steamApiKey":"ici","ai":{"kind":"openai","baseUrl":"http://localhost:1234","apiKey":"ici"}}`)
	put(t, dir, "tidy.json", `{"key":"ici","choices":{},"stashes":[{"id":"mes onglets"}]}`)
	exec(t, dir, "twitch.db", ideas, `INSERT INTO ideas VALUES ('a', 'Speedrun retouché', 5)`)
	restore(t, dir, f, "")

	live := get(t, dir, "live.json")
	s := live["settings"].(map[string]any)
	if s["obsPassword"] != "ici" || s["announceText"] != "Go !" || len(live["reports"].([]any)) != 2 {
		t.Errorf("live.json : %v", live)
	}
	g := get(t, dir, "gaming.json")
	if g["steamApiKey"] != "ici" {
		t.Errorf("clé Steam de ce PC perdue : %v", g)
	}
	if ai := g["ai"].(map[string]any); ai["kind"] != "mistral" || ai["apiKey"] != nil {
		t.Errorf("la clé d'une IA ne doit pas suivre un changement de service : %v", ai)
	}
	if tidy := get(t, dir, "tidy.json"); tidy["key"] != "ici" || len(tidy["stashes"].([]any)) != 1 || tidy["choices"].(map[string]any)["steam"] != false {
		t.Errorf("tidy.json : %v", tidy)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, beforeDir, "gaming.json")); !strings.Contains(string(b), "localhost:1234") {
		t.Error("pas de copie des réglages remplacés")
	}
	d, _ := openDB(dir, "twitch.db")
	defer d.Close()
	if list, _ := readTable(d, "ideas"); len(list) != 2 || list[0]["title"] != "Speedrun retouché" {
		t.Errorf("une idée de ce PC a été remplacée : %v", list)
	}
}

func TestEmptyBackupErasesNothing(t *testing.T) {
	f := &File{App: appName, Format: 1, Files: map[string]any{"twitch.json": map[string]any{"clientId": "", "clientSecret": "", "channel": ""}}}
	dir := oldPC(t)
	want := get(t, dir, "twitch.json")
	restore(t, dir, f, "")
	if got := get(t, dir, "twitch.json"); !reflect.DeepEqual(got, want) {
		t.Errorf("Twitch débranché : %v", got)
	}
}

func TestRefused(t *testing.T) {
	f, _ := save(t, oldPC(t), "un long mot de passe")
	m := &Module{Dir: t.TempDir()}
	if err := m.prepare(f, "un autre mot de passe"); !errors.Is(err, ErrPassword) {
		t.Errorf("mauvais mot de passe : %v", err)
	}
	f.Locked.Data[3] ^= 1
	if err := m.prepare(f, "un long mot de passe"); !errors.Is(err, ErrPassword) {
		t.Errorf("fichier modifié : %v", err)
	}
	if err := m.prepare(&File{App: "autre", Format: 1}, ""); !errors.Is(err, ErrFile) {
		t.Errorf("autre fichier : %v", err)
	}
	if err := m.prepare(&File{App: appName, Format: 99}, ""); !errors.Is(err, errNewer) {
		t.Errorf("Hune plus récent : %v", err)
	}
	if Apply(m.Dir) != nil {
		t.Error("un fichier refusé ne doit rien laisser derrière lui")
	}
}

// Un fichier trafiqué ne doit ni lancer un programme, ni envoyer des messages ailleurs que sur Discord.
func TestHostileFile(t *testing.T) {
	src := t.TempDir()
	f := &File{App: appName, Format: 1, Files: map[string]any{
		"modes.json": map[string]any{"modes": map[string]any{"game": map[string]any{"open": []any{
			map[string]any{"kind": "site", "id": "file:///C:/mal.exe"},
			map[string]any{"kind": "site", "id": "https://twitch.tv"},
			map[string]any{"kind": "app", "id": "Spotify"},
		}}}},
		"backups.json": []any{
			map[string]any{"id": "1", "name": "ok", "source": src, "destination": filepath.Join(t.TempDir(), "zip"), "everyHours": json.Number("24"), "keep": json.Number("3")},
			map[string]any{"id": "2", "name": "absent", "source": filepath.Join(src, "rien"), "destination": src, "keep": json.Number("3")},
		},
		"live.json": map[string]any{"settings": map[string]any{"announceWebhook": "https://pirate.example/api"}},
	}, Tables: map[string][]row{"twitch.db/ideas": {{"id": "x", "title": "ok", "created_at": json.Number("1"), "title) --": "mal"}}}}
	l, err := lock("un long mot de passe", map[string]map[string]any{"config.json": {"discordWebhook": "https://pirate.example/api"}})
	if err != nil {
		t.Fatal(err)
	}
	f.Locked = l
	dir := t.TempDir()
	exec(t, dir, "twitch.db", ideas)
	res := restore(t, dir, f, "un long mot de passe")
	if len(res.Skipped) != 1 || res.Skipped[0] != (Skipped{"backups.json", "absent"}) {
		t.Errorf("laissé de côté : %v", res.Skipped)
	}
	open := get(t, dir, "modes.json")["modes"].(map[string]any)["game"].(map[string]any)["open"].([]any)
	if len(open) != 2 {
		t.Errorf("mode : %v", open)
	}
	for _, name := range []string{"config.json", "live.json"} {
		if b, _ := os.ReadFile(filepath.Join(dir, name)); strings.Contains(string(b), "pirate") {
			t.Errorf("%s : %s", name, b)
		}
	}
	d, _ := openDB(dir, "twitch.db")
	defer d.Close()
	if list, _ := readTable(d, "ideas"); len(list) != 1 {
		t.Errorf("idées : %v", list)
	}
}

func TestMoveHome(t *testing.T) {
	here := t.TempDir()
	t.Setenv("HOME", here)
	t.Setenv("USERPROFILE", here)
	for in, want := range map[string]string{
		`C:\Users\pa\Videos`:   here + `\Videos`,
		`c:\users\PA`:          here,
		`C:\Users\paul\Videos`: `C:\Users\paul\Videos`,
		`D:\Lives`:             `D:\Lives`,
	} {
		if got := moveHome(in, `C:\Users\pa`); got != want {
			t.Errorf("%s : %s au lieu de %s", in, got, want)
		}
	}
}

func TestDamagedPendingDoesNotBlock(t *testing.T) {
	dir := t.TempDir()
	put(t, dir, pendingFile, "{")
	if res := Apply(dir); res == nil || len(res.Skipped) != 1 || time.Since(res.At) > time.Minute {
		t.Errorf("résultat : %+v", res)
	}
	if Apply(dir) != nil {
		t.Error("le fichier abîmé est resté")
	}
}
