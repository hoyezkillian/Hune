package toolbox

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"os"
	"path/filepath"
	"slices"
)

// heic convertit une photo d'iPhone. Elle est rangée en petits carreaux que ffmpeg n'assemble
// que depuis la version 8.1 : un ffmpeg plus ancien (installé par l'utilisateur) rendrait un
// seul carreau sans rien dire, d'où la vérification de la taille obtenue.
func heic(ctx context.Context, ffmpeg, src, out string) error {
	if err := run(ctx, "", ffmpeg, append(slices.Clone(base), "-i", src, "-frames:v", "1", "-update", "1", "-q:v", "2", out), func(string) {}); err != nil {
		return err
	}
	raw, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	f, err := os.Open(out)
	if err != nil {
		return err
	}
	defer f.Close()
	cfg, _, err := image.DecodeConfig(f)
	if err != nil {
		return err
	}
	if want := heicPixels(raw); cfg.Width*cfg.Height < want {
		return errors.New("le ffmpeg installé sur ton PC est trop ancien pour les photos d’iPhone : il faut la version 8.1 ou plus")
	}
	return nil
}

// heicPixels lit dans le fichier la taille de la plus grande image qu'il contient (boîtes « ispe »).
func heicPixels(raw []byte) int {
	raw = raw[:min(len(raw), 1<<20)] // la fiche est au début du fichier
	best := 0
	for {
		i := bytes.Index(raw, []byte("ispe"))
		if i < 0 || len(raw) < i+16 {
			return best
		}
		w, h := binary.BigEndian.Uint32(raw[i+8:]), binary.BigEndian.Uint32(raw[i+12:])
		if w < 1<<16 && h < 1<<16 {
			best = max(best, int(w)*int(h))
		}
		raw = raw[i+16:]
	}
}

// saveImage range une image convertie par la page (canvas) dans le dossier des résultats.
func (m *Module) saveImage(name, kind string, body io.Reader) (Job, error) {
	name = filepath.Base(name)
	if !is(name, []string{".jpg", ".png", ".webp"}) || (kind != "image" && kind != "discord") {
		return Job{}, errors.New("format inconnu")
	}
	raw, err := io.ReadAll(body)
	if err != nil {
		return Job{}, errors.New("envoi de l’image coupé")
	}
	return m.start(kind, name, nil, false, func(_ context.Context, _ *Job, dir string) (result, error) {
		p := filepath.Join(dir, "out")
		return result{path: p, name: name}, os.WriteFile(p, raw, 0o644)
	}), nil
}
