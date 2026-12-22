package care

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/system"
)

// later : on avance l'horloge plutôt que de vieillir les fichiers, car sous Windows
// la date de création compte aussi et ne se change pas simplement.
var later = time.Now().Add(100 * 24 * time.Hour)

func write(t *testing.T, path string, data []byte) string {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func exists(p string) bool { _, err := os.Lstat(p); return err == nil }

func big(fill byte) []byte { return bytes.Repeat([]byte{fill}, minDupSize+10) }

func TestTempOnlyOldEntries(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Temp")
	old := write(t, filepath.Join(dir, "old", "a.log"), []byte("12345"))
	mixedOld := write(t, filepath.Join(dir, "mixed", "a.log"), []byte("1"))
	mixedNew := write(t, filepath.Join(dir, "mixed", "b.log"), []byte("1"))
	if err := os.Chtimes(mixedNew, later, later); err != nil {
		t.Fatal(err)
	}
	if got := oldTemp(dir, time.Now()); len(got) != 0 {
		t.Fatalf("fichiers récents proposés : %v", got)
	}
	freed, skipped := cleanTemp(dir, later)
	if freed != 5 || skipped != 0 || exists(filepath.Dir(old)) {
		t.Fatalf("freed=%d skipped=%d", freed, skipped)
	}
	if !exists(mixedOld) || !exists(mixedNew) {
		t.Fatal("un dossier encore utilisé a été touché")
	}
}

func TestTempRefusesOtherFolders(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "Documents")
	write(t, filepath.Join(dir, "cv.pdf"), []byte("x"))
	if got := oldTemp(dir, later); got != nil {
		t.Fatalf("dossier non temporaire accepté : %v", got)
	}
}

func TestTempLeavesLinks(t *testing.T) {
	base := t.TempDir()
	target := write(t, filepath.Join(base, "Documents", "cv.pdf"), []byte("x"))
	dir := filepath.Join(base, "Temp")
	write(t, filepath.Join(dir, "sub", "a.log"), []byte("1"))
	if err := os.Symlink(filepath.Dir(target), filepath.Join(dir, "sub", "link")); err != nil {
		t.Skip("liens symboliques indisponibles :", err)
	}
	cleanTemp(dir, later)
	if !exists(target) {
		t.Fatal("un fichier hors du dossier temporaire a été supprimé")
	}
}

func TestDuplicates(t *testing.T) {
	root := t.TempDir()
	write(t, filepath.Join(root, "a.mp4"), big(1))
	write(t, filepath.Join(root, "sub", "copie.mp4"), big(1))
	write(t, filepath.Join(root, "autre.mp4"), big(2))
	almost := big(1)
	almost[len(almost)-1] = 9 // même taille, même début, fin différente
	write(t, filepath.Join(root, "presque.mp4"), almost)
	write(t, filepath.Join(root, "petit1.txt"), []byte("x"))
	write(t, filepath.Join(root, "petit2.txt"), []byte("x"))
	write(t, filepath.Join(root, "projet", ".git", "HEAD"), []byte("x"))
	write(t, filepath.Join(root, "projet", "a.mp4"), big(1))

	groups := findDuplicates([]string{root, filepath.Join(root, "sub")}) // racines imbriquées : pas de faux doublon
	if len(groups) != 1 || len(groups[0].Files) != 2 {
		t.Fatalf("groupes : %+v", groups)
	}
}

// Parcours complet, avec la vraie corbeille du système (Windows en CI).
func TestScanAndClean(t *testing.T) {
	home := t.TempDir()
	if runtime.GOOS != "windows" {
		t.Setenv("HOME", home)
		t.Setenv("XDG_DATA_HOME", filepath.Join(home, "share"))
	}
	dl := filepath.Join(home, "Downloads")
	setup := write(t, filepath.Join(dl, "setup.exe"), []byte("installer"))
	keep := write(t, filepath.Join(dl, "garder.zip"), []byte("zip"))
	changed := write(t, filepath.Join(dl, "modifié.zip"), []byte("zip"))
	d1 := write(t, filepath.Join(dl, "film.mp4"), big(3))
	d2 := write(t, filepath.Join(home, "Videos", "film.mp4"), big(3))

	m := New(Deps{})
	m.dirs = func() dirs { return dirs{downloads: dl, personal: []string{dl, filepath.Join(home, "Videos")}} }
	m.scan = runScan(m.dirs(), later, func(string) {})
	if len(m.scan.Downloads) != 3 || len(m.scan.Duplicates) != 1 {
		t.Fatalf("scan : %+v", m.scan)
	}
	write(t, changed, []byte("nouveau contenu"))

	ids := []string{"inconnu"}
	for _, it := range m.scan.Downloads {
		if it.Name != "garder.zip" {
			ids = append(ids, it.ID)
		}
		if it.Installer != (it.Name == "setup.exe") {
			t.Errorf("installer : %+v", it)
		}
	}
	for _, f := range m.scan.Duplicates[0].Files { // les DEUX exemplaires cochés
		ids = append(ids, f.ID)
	}
	res, err := m.clean(CleanInput{IDs: ids})
	if err != nil {
		t.Fatal(err)
	}
	if res.TrashedCount != 2 || res.Skipped != 2 {
		t.Fatalf("résultat : %+v", res)
	}
	if exists(setup) || !exists(keep) || !exists(changed) {
		t.Fatal("mauvais fichiers supprimés")
	}
	if exists(d1) == exists(d2) {
		t.Fatal("il doit rester exactement un exemplaire")
	}
	if len(m.scan.Downloads) != 2 || len(m.scan.Duplicates) != 0 {
		t.Fatalf("liste après nettoyage : %+v", m.scan)
	}
}

func calm() facts {
	return facts{
		metrics: system.Metrics{CPUPercent: 10, RAMUsedGB: 6, RAMTotalGB: 16, Disks: []system.Disk{{Mount: "/", UsedGB: 100, TotalGB: 500}}},
		apps:    []App{}, protected: func(n string) bool { return base(n) == "explorer" },
	}
}

func TestDiagnoseCalm(t *testing.T) {
	d := analyze(calm())
	if d.Level != "ok" || len(d.Findings) != 0 || len(d.Checked) != 3 {
		t.Fatalf("%+v", d)
	}
}

func TestDiagnoseCPU(t *testing.T) {
	f := calm()
	f.metrics.IntervalSeconds = 2
	for range 15 {
		f.metrics.CPUHistory = append(f.metrics.CPUHistory, 95)
	}
	f.apps = []App{{Name: "System Idle Process", CPUPercent: 99}, {Name: "blender.exe", CPUPercent: 80}, {Name: "explorer.exe", CPUPercent: 2}}
	d := analyze(f)
	if d.Level != "critical" || len(d.Findings) != 1 {
		t.Fatalf("%+v", d)
	}
	if a := d.Findings[0].Actions; len(a) != 1 || a[0].App != "blender.exe" || a[0].Label != "Fermer Blender" {
		t.Fatalf("actions : %+v", a)
	}

	// un pic d'une seconde ne compte pas
	f.metrics.CPUHistory = append(make([]float64, 14), 100)
	if d := analyze(f); len(d.Findings) != 0 {
		t.Fatalf("pic signalé : %+v", d)
	}
}

func TestDiagnoseNeverOffersToClose(t *testing.T) {
	for _, name := range []string{"explorer.exe", "chrome.exe", "MsMpEng.exe", "eldenring.exe"} {
		f := calm()
		f.metrics.CPUPercent = 95
		f.game, f.gameExes = "ELDEN RING", []string{"eldenring.exe"}
		f.apps = []App{{Name: name, CPUPercent: 60}}
		d := analyze(f)
		if len(d.Findings) != 1 || len(d.Findings[0].Actions) != 0 || !strings.Contains(d.Findings[0].Text, "60 %") {
			t.Errorf("%s : %+v", name, d.Findings)
		}
	}
}

func TestDiagnoseMemoryDiskUptime(t *testing.T) {
	f := calm()
	f.windows = true
	t.Setenv("SystemDrive", "C:")
	f.uptime = 12 * 86400
	f.metrics.RAMUsedGB = 14
	f.metrics.Disks = []system.Disk{{Mount: `C:\`, UsedGB: 497, TotalGB: 500}}
	f.apps = []App{{Name: "Discord.exe", RAMMB: 1536}}
	d := analyze(f)
	if len(d.Findings) != 3 || d.Level != "critical" || d.Findings[0].ID != "disk" {
		t.Fatalf("%+v", d)
	}
	if !strings.Contains(d.Findings[1].Text, "Discord (1,5 Go)") {
		t.Fatalf("texte : %s", d.Findings[1].Text)
	}
}
