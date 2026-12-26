package tray

import (
	"context"
	"testing"
	"time"
)

// L'icône et une notification sur un vrai Windows : rien ne doit bloquer, même envoyée trop tôt.
func TestRealNotify(t *testing.T) {
	Notify("Rappel", "avant l'icône", false)
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); Run(ctx, Options{Tooltip: "Hune", OnOpen: func() {}, OnQuit: func() {}}) }()
	for i := 0; i < 100 && target.Load() == 0; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if target.Load() == 0 {
		t.Fatal("pas d'icône")
	}
	Notify("Rappel", "lancer le live", true)
	for i := 0; i < 100 && len(notices) > 0; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if len(notices) > 0 {
		t.Error("notification restée en attente")
	}
	stop()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("l'icône ne s'arrête pas")
	}
}
