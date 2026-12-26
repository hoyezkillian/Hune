package launcher

import (
	"slices"
	"testing"
)

func TestAppArgs(t *testing.T) {
	a := appArgs("http://127.0.0.1:8484", 1280, 860, `C:\\Users\\x\\AppData\\Roaming\\hune\\browser`)
	for _, want := range []string{"--app=http://127.0.0.1:8484", "--window-size=1280,860", "--no-first-run", "--disable-sync", `--user-data-dir=C:\\Users\\x\\AppData\\Roaming\\hune\\browser`} {
		if !slices.Contains(a, want) {
			t.Errorf("il manque %q dans %v", want, a)
		}
	}
	if slices.ContainsFunc(appArgs("u", 1, 1, ""), func(s string) bool { return len(s) > 15 && s[:16] == "--user-data-dir=" }) {
		t.Error("pas de --user-data-dir sans dossier")
	}
}

func TestCommandExe(t *testing.T) {
	for cmd, want := range map[string]string{
		`"C:\Program Files\Google\Chrome\Application\chrome.exe" --single-argument %1`:        `C:\Program Files\Google\Chrome\Application\chrome.exe`,
		`"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --single-argument %1`: `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`,
		`"C:\Program Files\Mozilla Firefox\firefox.exe" -osint -url "%1"`:                     "",
		`C:\Users\x\AppData\Local\BraveSoftware\Brave-Browser\Application\brave.exe -- "%1"`:  `C:\Users\x\AppData\Local\BraveSoftware\Brave-Browser\Application\brave.exe`,
		"": "",
	} {
		if got := commandExe(cmd); got != want {
			t.Errorf("commandExe(%q) = %q, attendu %q", cmd, got, want)
		}
	}
}

func TestIsHuneWindow(t *testing.T) {
	for _, c := range []struct {
		class, title string
		want         bool
	}{
		{"Chrome_WidgetWin_1", "Lancement · Hune", true},
		{"Chrome_WidgetWin_1", "Vue d'ensemble · Hune", true},
		{"Chrome_WidgetWin_1", "Hune", true},
		{"Chrome_WidgetWin_1", "127.0.0.1:8484/launcher", false},
		{"Chrome_WidgetWin_1", "Hune - Google Chrome", false},
		{"Notepad", "Hune", false},
	} {
		if got := isHuneWindow(c.class, c.title); got != c.want {
			t.Errorf("isHuneWindow(%q, %q) = %v", c.class, c.title, got)
		}
	}
}

func TestShowRank(t *testing.T) {
	for _, c := range []struct {
		class, title string
		want         int
	}{
		{"Chrome_WidgetWin_1", "Gaming · Hune", 2},
		{"Chrome_WidgetWin_1", "Hune - Gaming · Hune", 2}, // installée depuis le navigateur
		{"Chrome_WidgetWin_1", "Gaming · Hune - Google Chrome", 1},
		{"Chrome_WidgetWin_1", "Gaming · Hune et 3 autres pages - Personnel - Microsoft\u200b Edge", 1},
		{"MozillaWindowClass", "Gaming · Hune — Mozilla Firefox", 1},
		{"Chrome_WidgetWin_1", "Lancement · Hune", 0},
		{"Chrome_WidgetWin_1", "hoyezkillian/hune - Google Chrome", 0},
		{"HunePanel", "Panneau Hune", 0},
	} {
		if got := showRank(c.class, c.title); got != c.want {
			t.Errorf("showRank(%q, %q) = %d", c.class, c.title, got)
		}
	}
}

func TestCenterIn(t *testing.T) {
	if x, y := centerIn(0, 0, 1920, 1040, 980, 640); x != 470 || y != 200 {
		t.Errorf("centerIn = %d,%d, attendu 470,200", x, y)
	}
	// second écran à gauche du principal
	if x, y := centerIn(-1280, 0, 0, 1024, 980, 640); x != -1130 || y != 192 {
		t.Errorf("centerIn = %d,%d, attendu -1130,192", x, y)
	}
	// fenêtre plus grande que l'écran : collée en haut à gauche
	if x, y := centerIn(0, 0, 800, 600, 980, 640); x != 0 || y != 0 {
		t.Errorf("centerIn = %d,%d, attendu 0,0", x, y)
	}
}
