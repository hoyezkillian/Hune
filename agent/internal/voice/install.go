package voice

// Ce que Hune télécharge pour comprendre la voix, une seule fois :
//   - sherpa-onnx 2.0.4 (Apache 2.0), la bibliothèque, depuis PyPI, où son équipe la publie ;
//   - Parakeet TDT 0.6B v3 de NVIDIA (CC BY 4.0), le modèle, qui connaît 25 langues dont le français
//     et l'anglais, préparé pour sherpa-onnx par son auteur sur Hugging Face.
// Adresses et empreintes fixes : un fichier différent est refusé.

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

type file struct {
	name, sha string
	size      int64
}

const modelURL = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/1b9656b62082e659d631466eedad15e7fa75b2e0/"

var (
	modelFiles = []file{
		{"tokens.txt", "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d", 93939},
		{"joiner.int8.onnx", "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98", 6355277},
		{"decoder.int8.onnx", "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5", 11845274},
		{"encoder.int8.onnx", "75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f", 653312901},
	}
	library = file{"sherpa_onnx_core-2.0.4-py3-none-win_amd64.whl", "c4ae7a06bedc35b52f1278c2dbddd5d33758ae0573a11357bcf87577c8502574", 18346926}
	// libraryFiles : les fichiers à sortir de l'archive
	libraryFiles = []string{"onnxruntime.dll", "sherpa-onnx-c-api.dll"}
	libraryURL   = "https://files.pythonhosted.org/packages/17/1c/c257f40d17c228c627961f7d65fbb2aa4397c7393cb6779b99eeb32f9947/" + library.name
)

// Installed : tout est là. Un fichier n'a son nom définitif qu'une fois vérifié.
func Installed(dir string) bool {
	for _, f := range modelFiles {
		if st, err := os.Stat(filepath.Join(dir, f.name)); err != nil || st.Size() != f.size {
			return false
		}
	}
	for _, name := range libraryFiles {
		if st, err := os.Stat(filepath.Join(dir, name)); err != nil || st.Size() == 0 {
			return false
		}
	}
	return true
}

// Install télécharge ce qui manque dans dir. progress : de 0 à 1.
func Install(ctx context.Context, dir string, progress func(float64)) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	total := library.size
	for _, f := range modelFiles {
		total += f.size
	}
	done := int64(0)
	get := func(f file, url string) error {
		start := done
		done += f.size
		return download(ctx, url, filepath.Join(dir, f.name), f, func(n int64) { progress(float64(start+n) / float64(total)) })
	}
	if slices.ContainsFunc(libraryFiles, func(name string) bool { _, err := os.Stat(filepath.Join(dir, name)); return err != nil }) {
		if err := get(library, libraryURL); err != nil {
			return err
		}
		archive := filepath.Join(dir, library.name)
		defer os.Remove(archive)
		if err := unpack(archive, dir); err != nil {
			return err
		}
	} else {
		done += library.size
	}
	for _, f := range modelFiles {
		if err := get(f, modelURL+f.name); err != nil {
			return err
		}
	}
	return nil
}

var client = &http.Client{Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, ResponseHeaderTimeout: 30 * time.Second}}

// download reprend là où il s'était arrêté, puis vérifie le tout.
func download(ctx context.Context, url, dest string, want file, progress func(int64)) error {
	if st, err := os.Stat(dest); err == nil && st.Size() == want.size {
		return nil
	}
	tmp := dest + ".part"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return err
	}
	defer f.Close()
	h := sha256.New()
	have, err := io.Copy(h, io.LimitReader(f, want.size))
	if err != nil {
		return err
	}
	if have < want.size {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
		if err != nil {
			return err
		}
		req.Header.Set("User-Agent", "hune")
		if have > 0 {
			req.Header.Set("Range", fmt.Sprintf("bytes=%d-", have))
		}
		res, err := client.Do(req)
		if err != nil {
			return err
		}
		defer res.Body.Close()
		switch {
		case res.StatusCode == http.StatusOK: // depuis le début
			have = 0
			h.Reset()
			if err := f.Truncate(0); err != nil {
				return err
			}
			if _, err := f.Seek(0, io.SeekStart); err != nil {
				return err
			}
		case res.StatusCode != http.StatusPartialContent || have == 0:
			return fmt.Errorf("%s : %s", want.name, res.Status)
		}
		count := &counter{n: have, tell: progress}
		if _, err := io.Copy(io.MultiWriter(f, h, count), io.LimitReader(res.Body, want.size-have+1)); err != nil {
			return err // le début reste là pour la prochaine fois
		}
	}
	if err := f.Close(); err != nil {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != want.sha {
		os.Remove(tmp)
		return errors.New(want.name + " : empreinte différente de celle attendue, fichier refusé")
	}
	return os.Rename(tmp, dest)
}

// counter annonce l'avancée tous les 4 Mo environ.
type counter struct {
	n, told int64
	tell    func(int64)
}

func (c *counter) Write(p []byte) (int, error) {
	c.n += int64(len(p))
	if c.n-c.told > 4<<20 {
		c.told = c.n
		c.tell(c.n)
	}
	return len(p), nil
}

// unpack sort les .dll de l'archive (un .whl est un .zip). Seul leur nom est gardé.
func unpack(archive, dir string) error {
	zr, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer zr.Close()
	left := slices.Clone(libraryFiles)
	for _, z := range zr.File {
		name := path.Base(strings.ReplaceAll(z.Name, `\`, "/"))
		i := slices.Index(left, name)
		if i < 0 {
			continue // la même .dll y est deux fois
		}
		left = slices.Delete(left, i, i+1)
		if err := extract(z, filepath.Join(dir, name)); err != nil {
			return err
		}
	}
	if len(left) > 0 {
		return fmt.Errorf("%s manque dans l'archive", left[0])
	}
	return nil
}

func extract(z *zip.File, dest string) error {
	r, err := z.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	f, err := os.OpenFile(dest+".part", os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
	if err != nil {
		return err
	}
	_, err = io.Copy(f, io.LimitReader(r, 100<<20))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(dest + ".part")
		return err
	}
	return os.Rename(dest+".part", dest)
}
