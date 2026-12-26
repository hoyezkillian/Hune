//go:build !windows

package launcher

// defaultChromium : seulement sous Windows pour l'instant.
func defaultChromium() string { return "" }

// installedExe : la liste des programmes de Windows n'existe pas ici, OpenIn cherche dans le PATH.
func installedExe(string) string { return "" }
