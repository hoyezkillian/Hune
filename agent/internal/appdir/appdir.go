// Package appdir donne le dossier où Hune range ses réglages (jeton, historique,
// config.json, profil de la fenêtre d'application…).
// Windows : %AppData%\hune ; Linux : ~/.config/hune ; Mac : ~/Library/Application Support/hune.
//
// Avant le renommage, ce dossier s'appelait « dash-safety ». Au premier lancement de
// Hune, on le renomme : réglages, jeton et historique sont gardés.
//
// Version du Microsoft Store : le dossier est celui de son paquet (package winstore).
package appdir

import (
	"log"
	"os"
	"path/filepath"
	"sync"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

const (
	Name   = "hune"
	legacy = "dash-safety" // ancien nom du dossier
)

var (
	once sync.Once
	dir  string
)

// Dir renvoie le dossier de Hune, "" si le système n'en donne pas.
// Le déplacement de l'ancien dossier n'est tenté qu'une fois par lancement.
func Dir() string {
	once.Do(func() {
		if d := winstore.DataDir(); d != "" {
			dir = d
			return
		}
		if base, err := os.UserConfigDir(); err == nil {
			dir = resolve(base)
		}
	})
	return dir
}

// resolve choisit le dossier dans base et déplace l'ancien si besoin.
// Si le déplacement échoue (un fichier encore ouvert, par exemple la fenêtre de
// l'appli restée ouverte pendant une mise à jour), on garde l'ancien dossier pour
// cette fois : rien n'est perdu, et on réessaiera au prochain lancement.
func resolve(base string) string {
	cur, old := filepath.Join(base, Name), filepath.Join(base, legacy)
	if _, err := os.Stat(cur); err == nil {
		return cur
	}
	if _, err := os.Stat(old); err != nil {
		return cur // nouvelle installation
	}
	if err := os.Rename(old, cur); err != nil {
		log.Printf("appdir: %s garde son ancien nom pour l'instant : %v", old, err)
		return old
	}
	log.Printf("appdir: réglages déplacés de %s vers %s", old, cur)
	return cur
}
