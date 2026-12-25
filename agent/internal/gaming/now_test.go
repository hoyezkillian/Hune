package gaming

import (
	"testing"
	"time"
)

func TestSecondCountsLiveFPS(t *testing.T) {
	f := newFPSMonitor("")
	t0 := time.Unix(1000, 0)
	at := t0
	for range 250 { // 2,5 s à 100 images par seconde
		f.last.add(at, 10)
		at = at.Add(10 * time.Millisecond)
	}
	if v, ok := f.now(at); !ok || v != 100 {
		t.Fatal(v, ok)
	}
	if _, ok := f.now(at.Add(10 * time.Second)); ok {
		t.Fatal("un vieux chiffre ne doit pas rester affiché")
	}
}
