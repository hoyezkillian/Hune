package shortcuts

import (
	"testing"
	"time"
)

// Sur un vrai Windows : poser un raccourci, l'appuyer, puis le retirer.
func TestRealHotkeys(t *testing.T) {
	got := make(chan Combo, 4)
	kb := newKeyboard(func(c Combo) { got <- c })
	other := newKeyboard(func(Combo) {})
	combo, err := ParseCombo("Ctrl+Shift+F20")
	if err != nil {
		t.Fatal(err)
	}
	if failed := kb.Set([]Combo{combo}); len(failed) != 0 {
		t.Fatalf("refusé : %v", failed)
	}
	if other.Set([]Combo{combo})[combo] == nil {
		t.Fatal("déjà pris, mais accepté une seconde fois")
	}

	keybd := user32.NewProc("keybd_event")
	press := func() {
		for _, k := range []uintptr{0x11, 0x10, uintptr(combo.VK)} {
			keybd.Call(k, 0, 0, 0)
		}
		for _, k := range []uintptr{uintptr(combo.VK), 0x10, 0x11} {
			keybd.Call(k, 0, 2, 0) // KEYEVENTF_KEYUP
		}
	}
	press()
	select {
	case c := <-got:
		if c != combo {
			t.Fatalf("%+v", c)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("l’appui n’est pas arrivé")
	}

	kb.Set(nil)
	press()
	select {
	case <-got:
		t.Fatal("raccourci retiré, mais toujours actif")
	case <-time.After(500 * time.Millisecond):
	}
	if failed := other.Set([]Combo{combo}); len(failed) != 0 {
		t.Fatalf("devrait être libre : %v", failed)
	}
	other.Set(nil)
}
