//go:build !windows

package editor

// userDir : Vidéos ou Musique, y compris sous leur nom français (Linux Mint).
func userDir(name string) string {
	french := map[string]string{"Videos": "Vidéos", "Music": "Musique"}[name]
	if p := home(french); isDir(p) {
		return p
	}
	return home(name)
}
