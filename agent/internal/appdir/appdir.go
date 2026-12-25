// Package appdir donne le dossier où Hune range ses réglages (jeton, historique,
// config.json, profil de la fenêtre d'application…).
// Windows : %AppData%\hune ; Linux : ~/.config/hune ; Mac : ~/Library/Application Support/hune.
//
// Avant le renommage, ce dossier s'appelait « dash-safety ». Au premier lancement de
// Hune, on le renomme : réglages, jeton et historique sont gardés.
package appdir

import (
	"log"
	"os"
	"path/filepath"
	"sync"
)

const (
	Name   = "hune"
	legacy = "dash-safety" // ancien nom du dossier
	trial  = "hune-essai"  // version d'essai (package trial) : jamais les réglages du vrai Hune
)

var (
	once sync.Once
	dir  string

	trialBuild bool
)

// UseTrial range tout dans le dossier de la version d'essai. À appeler avant Dir.
func UseTrial() { trialBuild = true }

// Installed : le dossier du Hune installé, sans rien y déplacer. "" si le système n'en donne pas.
func Installed() string {
	base, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(base, Name)
}

// Dir renvoie le dossier de Hune, "" si le système n'en donne pas.
// Le déplacement de l'ancien dossier n'est tenté qu'une fois par lancement.
func Dir() string {
	once.Do(func() {
		if base, err := os.UserConfigDir(); err == nil {
			if trialBuild {
				dir = filepath.Join(base, trial)
				return
			}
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
