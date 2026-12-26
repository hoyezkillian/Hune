package update

import (
	"os/exec"
	"slices"
	"strings"
	"testing"
)

func TestParseNews(t *testing.T) {
	body := "## Nouveautés\r\n\r\n- Un **rappel** à l'heure.\r\n- Le micro.\r\n\r\n<!-- What's new\r\n- A reminder.\r\n-->\r\n\r\n## Télécharger\r\n\r\n- **Windows** : Hune.exe\r\n"
	n := parseNews(body)
	if !slices.Equal(n.FR, []string{"Un rappel à l'heure.", "Le micro."}) || !slices.Equal(n.EN, []string{"A reminder."}) {
		t.Fatalf("%+v", n)
	}
	if n := parseNews("Télécharge le fichier.\n\n- **Windows** : Hune.exe"); len(n.FR)+len(n.EN) != 0 {
		t.Fatalf("ancien texte de release : %+v", n)
	}
	long := parseNews("## Nouveautés\n" + strings.Repeat("- "+strings.Repeat("é", 400)+"\n", 40))
	if len(long.FR) != maxNews || len([]rune(long.FR[0])) != maxNewsLen+1 {
		t.Fatalf("texte trop long gardé : %d lignes", len(long.FR))
	}
}

// Le texte écrit par le script de publication est bien relu par Hune.
func TestReleaseScript(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node absent")
	}
	const script = "../../../scripts/release-notes.mjs"
	out, err := exec.Command(node, script, "v1.0.0").Output()
	if err != nil {
		t.Fatal(err)
	}
	if n := parseNews(string(out)); len(n.FR) != 5 || len(n.EN) != 5 {
		t.Fatalf("%+v", n)
	}
	if exec.Command(node, script, "v9.9.9").Run() == nil {
		t.Fatal("une version sans nouveautés doit arrêter la publication")
	}
}
