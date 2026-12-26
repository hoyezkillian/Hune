//go:build windows

package launcher

import "testing"

// Edge est sur tous les Windows : sa place doit se trouver.
func TestFindBrowser(t *testing.T) {
	if findBrowser("edge") == "" {
		t.Error("Edge introuvable")
	}
	if p := findBrowser(`..\calc`); p != "" {
		t.Errorf("nom inconnu accepté : %s", p)
	}
}
