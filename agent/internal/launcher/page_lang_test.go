package launcher

import (
	"regexp"
	"strings"
	"testing"
)

func TestEnglishPage(t *testing.T) {
	for i := 0; i < len(launcherTexts); i += 2 {
		if !strings.Contains(pageHTML, launcherTexts[i]) {
			t.Errorf("texte absent de la page : %q", launcherTexts[i])
		}
	}
	page := inEnglish.Replace(pageHTML)
	page = regexp.MustCompile(`(?m)^\s*//.*$|<!--.*?-->|aria-label="[^"]*"|title="Français"`).ReplaceAllString(page, "")
	if left := regexp.MustCompile(`[^\s]*[éèêàùç]\S*`).FindAllString(page, -1); len(left) > 0 {
		t.Errorf("encore en français : %q", left)
	}
}
