package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/transfer"
)

// Un nouveau fichier de réglages doit être sauvegardé (sources ou tables du package transfer),
// ou laissé de côté volontairement (leftOut). Ce test repère celui qu'on aurait oublié.
func TestEverySettingsFileIsKnown(t *testing.T) {
	named := regexp.MustCompile(`Join\((?:dataDir|dir), "([a-z-]+\.(?:json|db))"\)`)
	seen := 0
	for _, root := range []string{".", "../../internal"} {
		err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
				return err
			}
			b, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			for _, m := range named.FindAllStringSubmatch(string(b), -1) {
				if m[1] == "manifest.json" {
					continue // extension du navigateur
				}
				seen++
				if !transfer.Known(m[1]) {
					t.Errorf("%s : %s n'est ni sauvegardé ni laissé de côté (internal/transfer/files.go)", path, m[1])
				}
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	if seen < 15 {
		t.Errorf("seulement %d fichiers trouvés : l'expression du test est à revoir", seen)
	}
}
