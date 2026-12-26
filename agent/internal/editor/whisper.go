package editor

// Whisper (OpenAI, licence MIT), dans sa version whisper.cpp : l'IA qui écoute la voix et
// l'écrit, avec l'heure de chaque mot. Tout tourne sur le PC, rien n'est envoyé en ligne.
//   - le programme whisper-cli vient de la page Releases officielle de whisper.cpp sur
//     GitHub (empreinte SHA-256 donnée par GitHub), rangé dans tools/whisper/ ;
//   - le modèle (le « cerveau », de 142 à 547 Mo) vient de la page officielle du projet sur
//     Hugging Face ; son empreinte SHA-1 est celle publiée dans le dépôt de whisper.cpp.

import (
	"archive/zip"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
)

// WhisperModel : un modèle proposé.
type WhisperModel struct {
	File string
	SHA1 string // relevée dans models/README.md de whisper.cpp
	MB   int
}

// whisperModels : "fast" = rapide, "precise" = bon équilibre (par défaut), "best" = le plus juste.
var whisperModels = map[string]WhisperModel{
	"fast":    {"ggml-base.bin", "465707469ff3a37a2b9b8d8f89f2f99de7299dac", 142},
	"precise": {"ggml-small.bin", "55356645c2b361a969dfd0ef2c5a50d530afd8d5", 466},
	"best":    {"ggml-large-v3-turbo-q5_0.bin", "e050f7970618a659205450ad97eb95a18d69c9ee", 547},
}

const (
	whisperReleases = "https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=15"
	whisperDownload = "https://github.com/ggml-org/whisper.cpp/releases/download/"
	modelBase       = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/"
)

// whisperCLI renvoie le chemin de whisper-cli : dans tools/whisper/, sinon dans le PATH.
func whisperCLI(toolsDir string) string {
	p := filepath.Join(toolsDir, "whisper", exeName("whisper-cli"))
	if st, err := os.Stat(p); err == nil && st.Size() > 0 {
		return p
	}
	return found(toolsDir, "whisper-cli")
}

// installWhisper télécharge whisper-cli pour Windows (archive .zip : le programme et ses .dll).
func installWhisper(ctx context.Context, dir string) (string, error) {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		return "", errors.New("installe whisper.cpp (programme whisper-cli) sur ce système, puis réessaie")
	}
	var rels []release
	res, err := get(ctx, httpClient, whisperReleases)
	if err != nil {
		return "", err
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(&rels)
	res.Body.Close()
	if err != nil {
		return "", err
	}
	// La dernière version qui publie le programme pour Windows (certaines n'ont que le code).
	name := regexp.MustCompile(`^whisper-bin-x64\.zip$`)
	for _, rel := range rels {
		a, ok := rel.pick(name)
		if !ok || !strings.HasPrefix(a.URL, whisperDownload) || a.Size > 200<<20 {
			continue
		}
		sha, err := rel.checksum(ctx, httpClient, a)
		if err != nil {
			return "", err
		}
		archive := filepath.Join(dir, "whisper.zip")
		if err := fetch(ctx, httpClient, a.URL, archive, sha, 200<<20); err != nil {
			return "", err
		}
		defer os.Remove(archive)
		dest := filepath.Join(dir, "whisper")
		if err := unzipFlat(archive, dest); err != nil {
			return "", err
		}
		if p := whisperCLI(dir); p != "" {
			return p, nil
		}
		return "", errors.New("whisper-cli absent de l'archive")
	}
	return "", errors.New("aucune version de whisper.cpp pour Windows trouvée")
}

// unzipFlat sort les .exe et .dll de l'archive dans dest, sans les sous-dossiers
// (le nom seul est gardé : un chemin piégé ne peut pas sortir du dossier).
func unzipFlat(archive, dest string) error {
	zr, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer zr.Close()
	if err := os.MkdirAll(dest, 0o700); err != nil {
		return err
	}
	for _, f := range zr.File {
		name := path.Base(strings.ReplaceAll(f.Name, `\`, "/"))
		ext := strings.ToLower(filepath.Ext(name))
		if f.FileInfo().IsDir() || (ext != ".exe" && ext != ".dll") || name == "." || name == ".." {
			continue
		}
		if err := extract(f, filepath.Join(dest, name)); err != nil {
			return err
		}
	}
	return nil
}

func extract(f *zip.File, dest string) error {
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(dest, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, io.LimitReader(rc, 200<<20))
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	return err
}

// whisperModel renvoie le chemin du modèle, et le télécharge la première fois.
// step reçoit ce qui se passe, et la part déjà téléchargée (de 0 à 1).
func (m *Module) whisperModel(ctx context.Context, id string, step func(text string, progress float64)) (string, error) {
	wm, ok := whisperModels[id]
	if !ok {
		return "", errors.New("modèle inconnu")
	}
	dest := filepath.Join(m.toolsDir, "whisper-models", wm.File)
	if st, err := os.Stat(dest); err == nil && st.Size() > 0 {
		return dest, nil
	}
	m.install.Lock()
	defer m.install.Unlock()
	if st, err := os.Stat(dest); err == nil && st.Size() > 0 {
		return dest, nil
	}
	step(fmt.Sprintf("téléchargement du modèle d'IA (%d Mo, une seule fois)…", wm.MB), 0)
	if err := os.MkdirAll(filepath.Dir(dest), 0o700); err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, modelBase+wm.File, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", "hune")
	res, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Hugging Face répond %s", res.Status)
	}
	tmp := dest + ".part"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return "", err
	}
	h := sha1.New()
	size := int64(wm.MB) << 20
	_, err = io.Copy(io.MultiWriter(f, h, &progressWriter{on: func(n int64) {
		step("", float64(n)/float64(size))
	}}), io.LimitReader(res.Body, size+size/5))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && hex.EncodeToString(h.Sum(nil)) != wm.SHA1 {
		err = errors.New("modèle d'IA : empreinte différente de celle publiée, fichier refusé")
	}
	if err != nil {
		os.Remove(tmp)
		return "", err
	}
	return dest, os.Rename(tmp, dest)
}

// Le modèle qui distingue une voix d'un bruit (Silero, licence MIT, moins de 1 Mo), publié par
// l'équipe de whisper.cpp. Son empreinte a été relevée au téléchargement, le 26 déc. 2026.
const (
	speechModel    = "ggml-silero-v6.2.0.bin"
	speechModelURL = "https://huggingface.co/ggml-org/whisper-vad/resolve/main/" + speechModel
	speechModelSHA = "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987"
)

// VoiceFiles : ce qu'il faut pour écrire une phrase dite au micro (package voice). Les modèles
// sont donnés depuis dir. ok est faux s'il manque quelque chose.
func (m *Module) VoiceFiles(id string) (dir, cli, model, vad string, ok bool) {
	wm := whisperModels[id]
	cli = whisperCLI(m.toolsDir)
	model, vad = filepath.Join("whisper-models", wm.File), filepath.Join("whisper-models", speechModel)
	ok = cli != "" && wm.File != ""
	for _, f := range []string{model, vad} {
		st, err := os.Stat(filepath.Join(m.toolsDir, f))
		ok = ok && err == nil && st.Size() > 0
	}
	return m.toolsDir, cli, model, vad, ok
}

// InstallVoice télécharge ce qui manque à VoiceFiles. Les sous-titres de l'éditeur s'en servent aussi.
func (m *Module) InstallVoice(ctx context.Context, id string, step func(text string, progress float64)) error {
	if err := m.whisperProgram(ctx, step); err != nil {
		return err
	}
	vad := filepath.Join(m.toolsDir, "whisper-models", speechModel)
	if _, err := os.Stat(vad); err != nil {
		if err := fetch(ctx, httpClient, speechModelURL, vad, speechModelSHA, 4<<20); err != nil {
			return err
		}
	}
	_, err := m.whisperModel(ctx, id, step)
	return err
}

// whisperProgram installe whisper-cli s'il n'est pas là.
func (m *Module) whisperProgram(ctx context.Context, step func(text string, progress float64)) error {
	m.install.Lock()
	defer m.install.Unlock()
	if whisperCLI(m.toolsDir) != "" {
		return nil
	}
	step("installation de Whisper (une seule fois)…", -1)
	if _, err := installWhisper(ctx, m.toolsDir); err != nil {
		return fmt.Errorf("Whisper : %w", err)
	}
	return nil
}

// progressWriter compte les octets écrits et annonce le total.
type progressWriter struct {
	n  int64
	on func(total int64)
}

func (p *progressWriter) Write(b []byte) (int, error) {
	p.n += int64(len(b))
	if p.n%(8<<20) < int64(len(b)) { // tous les 8 Mo environ
		p.on(p.n)
	}
	return len(b), nil
}
