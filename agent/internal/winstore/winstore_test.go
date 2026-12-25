package winstore

import (
	"path/filepath"
	"testing"
)

func TestFamilyFromPath(t *testing.T) {
	for exe, want := range map[string]string{
		`C:\Program Files\WindowsApps\KillianHoyez.Hune_1.0.0.0_x64__8wekyb3d8bbwe\Hune.exe`: "KillianHoyez.Hune_8wekyb3d8bbwe",
		`D:\windowsapps\Hune_1.0.0.0_x64_fr_abc\app\Hune.exe`:                                "Hune_abc",
		`C:\Users\moi\Desktop\Hune.exe`:                                                      "",
		`C:\Users\moi\WindowsApps\Hune.exe`:                                                  "",
		`C:\Users\moi\a_b_c_d_e\Hune.exe`:                                                    "",
		`Hune.exe`:                                                                           "",
	} {
		if got := familyFromPath(exe); got != want {
			t.Errorf("%s : %q, voulu %q", exe, got, want)
		}
	}
}

func TestDataDir(t *testing.T) {
	if got := dataDir("local", ""); got != "" {
		t.Errorf("hors du Store : %q", got)
	}
	if got, want := dataDir("local", "Hune_abc"), filepath.Join("local", "Packages", "Hune_abc", "LocalState", "hune"); got != want {
		t.Errorf("%q, voulu %q", got, want)
	}
}
