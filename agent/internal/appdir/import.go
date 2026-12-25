package appdir

import (
	"errors"
	"io"
	"log"
	"os"
	"path/filepath"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

// notCopied : ce qui appartient à l'autre copie de Hune (mot de passe, clé du Stream Deck,
// réglages en attente de retour).
var notCopied = map[string]bool{"auth.json": true, "deck.json": true, "restore.json": true}

// importedMark : posé une fois la copie faite, pour ne jamais recommencer.
const importedMark = ".repris"

// Import reprend, au premier lancement de la version du Store, les réglages du Hune téléchargé
// sur le site : la personne qui change de version retrouve tout. L'autre dossier reste intact.
// À appeler une fois le port ouvert : l'autre Hune est alors arrêté et n'écrit plus rien.
func Import() {
	base, err := os.UserConfigDir()
	if to := winstore.DataDir(); err == nil && to != "" {
		if err := importFrom(filepath.Join(base, Name), to); err != nil {
			log.Printf("appdir: réglages de l'autre version : %v", err)
		}
	}
}

// importFrom copie les fichiers du dossier (réglages et bases), pas les sous-dossiers : outils,
// vidéos et profil du navigateur se refont tout seuls. Un fichier déjà présent est gardé.
func importFrom(from, to string) error {
	mark := filepath.Join(to, importedMark)
	if _, err := os.Stat(mark); err == nil {
		return nil
	}
	if err := os.MkdirAll(to, 0o700); err != nil {
		return err
	}
	list, err := os.ReadDir(from)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	for _, e := range list {
		if !e.Type().IsRegular() || notCopied[e.Name()] {
			continue
		}
		if err := copyNew(filepath.Join(from, e.Name()), filepath.Join(to, e.Name())); err != nil && !errors.Is(err, os.ErrExist) {
			return err
		}
	}
	return os.WriteFile(mark, nil, 0o600)
}

func copyNew(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if err = errors.Join(err, out.Close()); err != nil {
		_ = os.Remove(to) // à moitié copié : on réessaiera au prochain lancement
	}
	return err
}
