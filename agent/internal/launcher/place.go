package launcher

import "strings"

// placement : ce qu'on fait de la fenêtre d'application une fois qu'elle est apparue.
type placement int

const (
	placeCenter   placement = iota // au milieu de l'écran (fenêtre de choix au lancement)
	placeMaximize                  // agrandie sur tout l'écran (dashboard en mode Application)
)

// isHuneWindow reconnaît une fenêtre Chrome/Edge qui affiche Hune : toutes les fenêtres
// Chromium ont la classe Chrome_WidgetWin_1, et nos pages ont un titre en « … · Hune » ou « Hune ».
func isHuneWindow(class, title string) bool {
	return class == "Chrome_WidgetWin_1" && (title == "Hune" || strings.HasSuffix(title, " · Hune"))
}

// centerIn renvoie le coin haut gauche d'une fenêtre w×h centrée dans la zone (left, top, right, bottom).
func centerIn(left, top, right, bottom, w, h int32) (x, y int32) {
	x = left + (right-left-w)/2
	y = top + (bottom-top-h)/2
	return max(x, left), max(y, top)
}

// showRank dit si une fenêtre montre déjà Hune, pour la remettre devant plutôt que d'en ouvrir une
// autre : 2, la fenêtre « Application » ; 1, un navigateur dont l'onglet affiché est Hune
// (« Gaming · Hune - Google Chrome ») ; 0, autre chose, fenêtre de choix du lancement comprise.
func showRank(class, title string) int {
	title = strings.ReplaceAll(title, "\u200b", "") // Edge glisse un caractère invisible dans son nom
	switch {
	case class != "Chrome_WidgetWin_1" && class != "MozillaWindowClass", launcherTitles[title]:
		return 0
	case isHuneWindow(class, title):
		return 2
	case strings.Contains(title, " · Hune - "), strings.Contains(title, " · Hune — "), strings.Contains(title, " · Hune et "), strings.Contains(title, " · Hune and "):
		return 1
	}
	return 0
}

// launcherTitles : la fenêtre de choix du lancement. Elle n'est pas encore Hune.
var launcherTitles = map[string]bool{"Lancement · Hune": true, "Starting · Hune": true}

// Show ouvre Hune, ou remet devant la fenêtre où il est déjà ouvert.
func Show(url string) error {
	if ShowOpen() {
		return nil
	}
	return Open(ModeApp, url)
}
