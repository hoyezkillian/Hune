package voice

import (
	"testing"
	"time"
)

// Le service audio de Windows tarde à répondre : la page n'attend pas, la liste arrive ensuite.
func TestMicListNeverHoldsThePage(t *testing.T) {
	release := make(chan struct{})
	l := micList{list: func() []string { <-release; return []string{"Micro"} }}
	start := time.Now()
	if got := l.Last(); len(got) != 0 {
		t.Fatalf("liste donnée avant la réponse : %q", got)
	}
	if d := time.Since(start); d > time.Second {
		t.Fatalf("la page a attendu %v", d)
	}
	close(release)
	if got := l.Last(); len(got) != 1 || got[0] != "Micro" {
		t.Fatalf("la liste n'est pas arrivée : %q", got)
	}
}
