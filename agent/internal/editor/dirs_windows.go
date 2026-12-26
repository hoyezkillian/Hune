package editor

import "golang.org/x/sys/windows"

// userDir : le vrai dossier Vidéos ou Musique, même déplacé dans OneDrive ou sur un autre disque.
func userDir(name string) string {
	id := windows.FOLDERID_Videos
	if name == "Music" {
		id = windows.FOLDERID_Music
	}
	if p, err := windows.KnownFolderPath(id, 0); err == nil {
		return p
	}
	return home(name)
}
