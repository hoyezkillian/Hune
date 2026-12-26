package challenge

// Le fond importé : un panneau dessiné ailleurs, sur lequel on pose ses blocs.

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

const maxPicture = 6 << 20 // en base64 : environ 4,5 Mo d'image

// Picture dit quelle image est derrière les blocs. L'image elle-même reste à part.
type Picture struct {
	ID    string  `json:"id"` // change avec l'image ; vide = aucune
	Ratio float64 `json:"ratio"`
}

// decode lit une image « data:image/png;base64,… ». nil : ce n'en est pas une.
func decode(data string) (kind string, b []byte) {
	head, body, ok := strings.Cut(data, ";base64,")
	kind = strings.TrimPrefix(head, "data:")
	if !ok || kind != "image/png" && kind != "image/jpeg" && kind != "image/gif" {
		return "", nil
	}
	b, err := base64.StdEncoding.DecodeString(body)
	if err != nil || http.DetectContentType(b) != kind {
		return "", nil
	}
	return kind, b
}

func isPicture(data string) bool {
	_, b := decode(data)
	return b != nil
}

func describe(data string) (Picture, error) {
	if data == "" {
		return Picture{}, nil
	}
	_, b := decode(data)
	size, _, err := image.DecodeConfig(bytes.NewReader(b))
	if len(data) > maxPicture || err != nil || size.Width < 16 || size.Height < 16 || size.Width > 8192 || size.Height > 8192 {
		return Picture{}, errors.New("image illisible ou trop lourde : choisis un PNG, un JPEG ou un GIF de moins de 4 Mo")
	}
	sum := sha256.Sum256(b)
	return Picture{ID: hex.EncodeToString(sum[:6]), Ratio: float64(size.Width) / float64(size.Height)}, nil
}

func (m *Module) picturePath() string {
	return filepath.Join(filepath.Dir(m.path), "challenge-image.json")
}

func (m *Module) loadPicture() {
	var saved struct {
		Image string `json:"image"`
	}
	b, _ := os.ReadFile(m.picturePath())
	_ = json.Unmarshal(b, &saved)
	p, err := describe(saved.Image)
	if err != nil {
		saved.Image = ""
	}
	m.image, m.c.Picture = saved.Image, p
}

func (m *Module) setPicture(data string) error {
	p, err := describe(data)
	if err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	b, _ := json.Marshal(map[string]string{"image": data})
	if safefile.Write(m.picturePath(), b, 0o600) != nil {
		return errors.New("impossible d’enregistrer le défi")
	}
	m.image, m.c.Picture = data, p
	m.tell()
	return nil
}
