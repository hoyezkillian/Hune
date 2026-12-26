package update

import "strings"

// News : les nouveautés d'une version, lues dans le texte de sa release. Écrites par
// scripts/release-notes.mjs, l'anglais dans un commentaire invisible sur GitHub.
type News struct {
	FR []string `json:"fr"`
	EN []string `json:"en"`
}

// Un texte de release se modifie à la main : on borne ce qu'on en montre.
const (
	maxNews    = 12
	maxNewsLen = 300
)

func parseNews(body string) News {
	n := News{FR: []string{}, EN: []string{}}
	var to *[]string
	for line := range strings.Lines(body) {
		line = strings.TrimSpace(line)
		switch {
		case line == "## Nouveautés":
			to = &n.FR
		case strings.HasPrefix(line, "<!-- What's new"):
			to = &n.EN
		case strings.HasPrefix(line, "#"), line == "-->":
			to = nil
		case to != nil && len(*to) < maxNews:
			if item, ok := strings.CutPrefix(line, "- "); ok {
				item = strings.ReplaceAll(item, "**", "")
				if r := []rune(item); len(r) > maxNewsLen {
					item = string(r[:maxNewsLen]) + "…"
				}
				*to = append(*to, item)
			}
		}
	}
	return n
}
