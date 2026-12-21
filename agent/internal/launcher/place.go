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
