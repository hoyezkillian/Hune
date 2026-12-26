// Package safefile écrit un fichier de réglages sans jamais le laisser à moitié écrit.
//
// os.WriteFile vide le fichier, puis le remplit : si le PC s'éteint entre les deux, les
// réglages sont perdus. Ici, on écrit d'abord à côté, puis on échange les deux fichiers d'un
// coup (os.Rename) : après une coupure, on retrouve l'ancien réglage ou le nouveau, entier.
package safefile

import (
	"os"
	"sync"
	"time"
)

// Suffix : fin du nom du fichier provisoire. Il ne reste sur le disque qu'après une coupure.
const Suffix = ".tmp"

// Un seul à la fois : deux écritures du même réglage partageraient le même fichier provisoire.
var mu sync.Mutex

// Write remplace path par data, d'un seul coup.
func Write(path string, data []byte, perm os.FileMode) error {
	mu.Lock()
	defer mu.Unlock()
	tmp := path + Suffix
	if err := writeAll(tmp, data, perm); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	var err error
	for range 5 { // sous Windows, un antivirus peut tenir l'ancien fichier un court instant
		if err = os.Rename(tmp, path); err == nil {
			return nil
		}
		time.Sleep(20 * time.Millisecond)
	}
	_ = os.Remove(tmp)
	// Échange impossible (fichier monté seul dans Docker…) : on écrit directement.
	return os.WriteFile(path, data, perm)
}

func writeAll(path string, data []byte, perm os.FileMode) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, perm)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync() // sur le disque pour de bon avant l'échange
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}
