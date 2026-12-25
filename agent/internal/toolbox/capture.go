package toolbox

import (
	"context"
	"image/png"
	"os"
	"path/filepath"
	"time"
)

// Capture photographie l'écran où se trouve la souris, après un délai, et le met aussi dans le
// presse-papiers : il n'y a plus qu'à faire Ctrl+V. Un jeu en plein écran exclusif sort noir,
// c'est une limite de Windows.
func (m *Module) Capture(delay time.Duration) (Job, error) {
	if !m.deps.Local || !isWindows {
		return Job{}, errNotHere
	}
	name := "Capture " + time.Now().Add(delay).Format("2006-01-02 15-04-05") + ".png"
	return m.start("capture", name, nil, false, func(ctx context.Context, j *Job, dir string) (result, error) {
		m.update(j, "place la bonne fenêtre devant…", 0)
		select {
		case <-time.After(delay):
		case <-ctx.Done():
			return result{}, ctx.Err()
		}
		img, err := grabScreen()
		if err != nil {
			return result{}, err
		}
		p := filepath.Join(dir, "out.png")
		f, err := os.Create(p)
		if err != nil {
			return result{}, err
		}
		enc := png.Encoder{CompressionLevel: png.BestSpeed}
		err = enc.Encode(f, img)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		note := ""
		if err == nil && copyImage(img) == nil {
			note = "Déjà copiée : colle-la avec Ctrl+V."
		}
		return result{path: p, name: name, note: note}, err
	}), nil
}

// Snip ouvre l'outil Capture d'écran de Windows, pour ne garder qu'une zone.
func (m *Module) Snip() error {
	if !m.deps.Local || !isWindows {
		return errNotHere
	}
	return openSnip()
}
