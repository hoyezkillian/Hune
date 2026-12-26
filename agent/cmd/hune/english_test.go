package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

var (
	looksFrench = regexp.MustCompile(`[àâçèéêëîïôùûœÀÇÈÉÊÎÔ’«»]|(?i)\b(le|la|les|un|une|des|du|de|pas|ton|ta|tes|est|sur|dans|pour|avec|introuvable|inconnue?|invalide|impossible)\b`)
	verb        = regexp.MustCompile(`%[-+.\d]*[a-zA-Z]|%%|\((s|x)\)|\{\w+\}`)
	letters     = regexp.MustCompile(`\pL{3,}`)
)

// Textes que personne ne lit dans Hune : journaux, base de données, consignes à l'IA, mots reconnus.
var notShown = map[string]bool{
	"internal/transfer/files.go": true, "internal/update/news.go": true, "internal/launcher/page.go": true, "internal/clips/words.go": true, "internal/voice/examples.go": true, "internal/i18n": true,
	"internal/gaming/vdf.go": true, "internal/text/text.go": true, "internal/care/os_other.go": true, "internal/modes/names.go": true, "tools/winres": true,
}

// TestEverythingHasEnglish lit le code de l'agent : tout texte français montré à l'utilisateur
// doit être dans le catalogue (internal/i18n/en.go), en entier ou comme bout d'une phrase.
func TestEverythingHasEnglish(t *testing.T) {
	i18n.Set(i18n.English)
	defer i18n.Set(i18n.French)
	root := filepath.Join("..", "..")
	files := token.NewFileSet()
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		rel = filepath.ToSlash(rel)
		if notShown[rel] || notShown[filepath.ToSlash(filepath.Dir(rel))] {
			return nil
		}
		f, err := parser.ParseFile(files, path, nil, 0)
		if err != nil {
			return err
		}
		ast.Inspect(f, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.ImportSpec:
				return false
			case *ast.FuncDecl:
				return x.Name.Name != "TutorialPrompt" // consigne à l'IA
			case *ast.ValueSpec:
				return x.Names[0].Name != "months" && x.Names[0].Name != "shorteners"
			case *ast.CallExpr: // log.Printf, flag.String…
				if s, ok := x.Fun.(*ast.SelectorExpr); ok {
					if p, ok := s.X.(*ast.Ident); ok && (p.Name == "log" || p.Name == "flag" || p.Name == "regexp") {
						return false
					}
				}
			case *ast.BasicLit:
				if x.Kind != token.STRING {
					return true
				}
				s, _ := strconv.Unquote(x.Value)
				if len(s) > 330 || !looksFrench.MatchString(s) || strings.HasPrefix(s, "Date : ") { // plus long : une consigne à l'IA ou une page
					return true
				}
				if sample := verb.ReplaceAllString(s, "7"); i18n.T(sample) != sample {
					return true
				}
				for _, piece := range verb.Split(s, -1) {
					if letters.MatchString(piece) && !i18n.Known(piece) {
						t.Errorf("%s:%d : %q n'a pas d'anglais (internal/i18n/en.go)", rel, files.Position(x.Pos()).Line, s)
						break
					}
				}
			}
			return true
		})
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
