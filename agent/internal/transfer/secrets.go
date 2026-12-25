package transfer

// Chiffrement des comptes et des clés avec le mot de passe choisi : scrypt en tire une clé
// (volontairement lent, pour décourager les essais en série), AES-256-GCM chiffre et vérifie
// que rien n'a été modifié.

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/json"
	"errors"

	"golang.org/x/crypto/scrypt"
)

// MinPassword : le fichier peut traîner sur une clé USB ou dans un mail.
const MinPassword = 8

var ErrPassword = errors.New("mot de passe incorrect")

// Locked : la partie chiffrée du fichier.
type Locked struct {
	Salt  []byte `json:"salt"`
	Nonce []byte `json:"nonce"`
	Data  []byte `json:"data"`
}

func seal(password string, salt []byte) (cipher.AEAD, error) {
	key, err := scrypt.Key([]byte(password), salt, 1<<16, 8, 1, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

func lock(password string, secrets map[string]map[string]any) (*Locked, error) {
	b, err := json.Marshal(secrets)
	if err != nil {
		return nil, err
	}
	l := &Locked{Salt: make([]byte, 16), Nonce: make([]byte, 12)}
	_, _ = rand.Read(l.Salt)
	_, _ = rand.Read(l.Nonce)
	gcm, err := seal(password, l.Salt)
	if err != nil {
		return nil, err
	}
	l.Data = gcm.Seal(nil, l.Nonce, b, nil)
	return l, nil
}

func (l *Locked) open(password string) (map[string]map[string]any, error) {
	if len(l.Salt) != 16 || len(l.Nonce) != 12 {
		return nil, ErrFile
	}
	gcm, err := seal(password, l.Salt)
	if err != nil {
		return nil, err
	}
	b, err := gcm.Open(nil, l.Nonce, l.Data, nil)
	if err != nil {
		return nil, ErrPassword
	}
	var out map[string]map[string]any
	if decode(b, &out) != nil {
		return nil, ErrFile
	}
	return out, nil
}
