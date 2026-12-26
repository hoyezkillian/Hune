// Package trial : la version d'essai de Hune, à ouvrir avant de publier.
//
// C'est le même programme, compilé par scripts/build-essai.sh avec une version « essai-… ».
// Il ne touche jamais au Hune installé : dossier à part (%AppData%\hune-essai), port à part
// (8485), pas de mise à jour ni de lancement avec Windows. Il part d'une copie des réglages du
// Hune installé, refaite à chaque nouvelle version d'essai.
//
// Les deux ne tournent pas ensemble : raccourcis clavier pris deux fois, alertes en double.
// L'essai demande donc à fermer l'autre, et attend l'accord.
package trial

import (
	"errors"
	"io"
	"io/fs"
	"log"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/console"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

const (
	InstalledAddr = "127.0.0.1:8484"
	Addr          = "127.0.0.1:8485"
	marker        = "essai.txt" // la version d'essai pour laquelle la copie a été faite
)

// Is reconnaît une version d'essai à son nom.
func Is(version string) bool { return strings.HasPrefix(version, "essai-") }

// notCopied : ce que l'essai ne reprend pas.
var notCopied = []string{
	"auth.json",      // mot de passe d'accès par le réseau : l'essai reste sur ce PC
	"deck.json",      // adresse et clé lues par le Stream Deck
	"actions.json",   // adresses bloquées dans le pare-feu, déjà en place
	"toolbox.json",   // « Annuler » du dernier rangement : il appartient au vrai Hune
	"backups.json",   // sinon l'essai lancerait aussi les sauvegardes, et effacerait les plus vieilles
	"publish.json",   // TikTok change sa clé à chaque usage : le vrai Hune serait déconnecté
	"server.json",    // « Retirer » dans l'essai effacerait la clé du vrai Hune sur le serveur
	"reminders.json", // sinon chaque rappel sonnerait deux fois : dans l'essai, puis dans le vrai Hune
	"restore.json",
}

// Start ferme le Hune installé (avec l'accord de la personne) et copie ses réglages.
// false : l'essai ne doit pas s'ouvrir.
func Start(installed, dir, version string) bool {
	if !closeInstalled() {
		return false
	}
	if err := prepare(installed, dir, version); err != nil {
		log.Printf("essai : réglages non copiés : %v", err) // l'essai s'ouvre quand même, sans eux
	}
	return true
}

func closeInstalled() bool {
	if !running() {
		return true
	}
	if !console.CanAsk {
		log.Print(i18n.T("Ton Hune habituel est encore ouvert : quitte-le, puis relance l'essai."))
		return false
	}
	if !console.Ask("Hune", i18n.T("Ton Hune habituel est ouvert.\n\nPour essayer la nouvelle version, il faut d'abord le fermer. Si un live ou une vidéo est en cours, attends la fin.\n\nLe fermer et ouvrir l'essai ?"), console.YesNo) {
		return false
	}
	for {
		// 8 s : le temps que Hune range tout. Lancé en administrateur, il n'écoute pas l'essai.
		// Redemandé à chaque tour : un Hune qui vient de s'ouvrir n'a pas encore son icône.
		for range 40 {
			quit()
			if !running() {
				time.Sleep(500 * time.Millisecond) // il ferme ses bases juste après son port
				return true
			}
			time.Sleep(200 * time.Millisecond)
		}
		if !console.Ask("Hune", i18n.T("Ton Hune habituel est encore ouvert.\n\nFerme-le : clic droit sur son icône près de l'horloge, puis Quitter. Clique ensuite sur Réessayer."), console.RetryCancel) {
			return false
		}
	}
}

func running() bool {
	c, err := net.DialTimeout("tcp", InstalledAddr, time.Second)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

// prepare copie les réglages et les historiques, une fois par version d'essai.
// Le dossier d'origine est seulement lu.
func prepare(from, to, version string) error {
	mark := filepath.Join(to, marker)
	if b, err := os.ReadFile(mark); err == nil && string(b) == version {
		return nil
	}
	if a, err := filepath.Abs(from); err != nil || from == "" {
		return errors.New("no installed folder")
	} else if b, _ := filepath.Abs(to); a == b {
		return errors.New("same folder as the installed Hune")
	}
	if err := os.MkdirAll(to, 0o700); err != nil {
		return err
	}
	entries, err := os.ReadDir(from)
	if err != nil && !errors.Is(err, fs.ErrNotExist) { // pas de Hune installé : essai à neuf
		return err
	}
	var failed error
	for _, e := range entries {
		n := e.Name()
		ext := filepath.Ext(n)
		if !e.Type().IsRegular() || ext != ".json" && ext != ".db" || slices.Contains(notCopied, n) {
			continue
		}
		dst := filepath.Join(to, n)
		if ext == ".db" {
			// SQLite garde ses dernières écritures à côté, dans « -wal » : les deux vont ensemble.
			_ = os.Remove(dst + "-shm")
			if err := copyFile(filepath.Join(from, n+"-wal"), dst+"-wal"); errors.Is(err, fs.ErrNotExist) {
				_ = os.Remove(dst + "-wal")
			} else if err != nil {
				failed = errors.Join(failed, err)
			}
		}
		failed = errors.Join(failed, copyFile(filepath.Join(from, n), dst))
	}
	if failed != nil {
		return failed // pas de repère : on réessaiera au prochain lancement
	}
	return os.WriteFile(mark, []byte(version), 0o600)
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	return errors.Join(err, out.Close())
}
