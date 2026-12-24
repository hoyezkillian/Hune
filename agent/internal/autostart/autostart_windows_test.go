//go:build windows

package autostart

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// Essai dans le vrai registre, sous un autre nom que celui de Hune.
func TestRegistry(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "avec des espaces")
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	exe := filepath.Join(dir, "Hune.exe")
	if err := os.WriteFile(exe, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	r := runEntry{exe: exe, name: "HuneTest"}
	t.Cleanup(func() { _ = r.disable() })
	expect := func(step string, want bool) {
		t.Helper()
		if got, err := r.enabled(); err != nil || got != want {
			t.Fatalf("%s : %v %v, voulu %v", step, got, err, want)
		}
	}
	target := func() []string {
		t.Helper()
		cmd, err := r.command()
		if err != nil {
			t.Fatal(err)
		}
		args, err := windows.DecomposeCommandLine(cmd)
		if err != nil {
			t.Fatal(err)
		}
		return args
	}

	expect("au départ", false)
	if err := r.repair(); err != nil {
		t.Fatal(err)
	}
	expect("repair n'active jamais", false)
	if err := r.enable(); err != nil {
		t.Fatal(err)
	}
	expect("activé", true)
	if a := target(); len(a) != 2 || a[0] != exe || a[1] != Flag {
		t.Fatalf("ligne inscrite : %q", a)
	}

	// Coupé depuis le Gestionnaire des tâches : on le voit, et on peut le remettre.
	k, _, err := registry.CreateKey(registry.CURRENT_USER, approvedKey, registry.SET_VALUE)
	if err != nil {
		t.Fatal(err)
	}
	defer k.Close()
	if err := k.SetBinaryValue(r.name, []byte{3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}); err != nil {
		t.Fatal(err)
	}
	expect("coupé par Windows", false)
	if err := r.enable(); err != nil {
		t.Fatal(err)
	}
	expect("remis", true)

	// Une autre copie lancée ne prend pas la place de la première…
	other := runEntry{exe: filepath.Join(dir, "Copie.exe"), name: r.name}
	if err := other.repair(); err != nil {
		t.Fatal(err)
	}
	if a := target(); a[0] != exe {
		t.Fatalf("chemin remplacé à tort : %q", a)
	}
	// … sauf si le premier fichier a disparu (déplacé).
	if err := os.Remove(exe); err != nil {
		t.Fatal(err)
	}
	if err := other.repair(); err != nil {
		t.Fatal(err)
	}
	if a := target(); a[0] != other.exe || a[1] != Flag {
		t.Fatalf("chemin pas réparé : %q", a)
	}

	if err := r.disable(); err != nil {
		t.Fatal(err)
	}
	expect("retiré", false)
}
