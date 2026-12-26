package editor

// Outils externes de l'éditeur, comme PresentMon pour HUNE Gaming :
//   - yt-dlp (licence Unlicense) télécharge une VOD Twitch, comme le fait le lecteur de Twitch ;
//   - ffmpeg (build GPL de BtbN, qui contient l'encodeur x264) découpe et assemble la vidéo ;
//   - deno (licence MIT) fait tourner le petit code JavaScript que YouTube impose à yt-dlp
//     (https://github.com/yt-dlp/yt-dlp/wiki/EJS). Demandé seulement par la page « Outils ».
// On prend d'abord la version déjà installée sur le PC (dans le PATH). Sinon Hune la
// télécharge depuis la page Releases officielle sur GitHub, vérifie l'empreinte SHA-256
// publiée, et la range dans son dossier tools/.

import (
	"archive/zip"
	"bufio"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

// release : la partie utile de la réponse de l'API GitHub.
type release struct {
	Assets []asset `json:"assets"`
}

type asset struct {
	Name   string `json:"name"`
	URL    string `json:"browser_download_url"`
	Size   int64  `json:"size"`
	Digest string `json:"digest"` // "sha256:…" (GitHub le calcule pour chaque fichier publié)
}

// pick choisit le premier fichier qui correspond à l'un des motifs (dans l'ordre de préférence).
func (r release) pick(patterns ...*regexp.Regexp) (asset, bool) {
	for _, p := range patterns {
		for _, a := range r.Assets {
			if p.MatchString(a.Name) {
				return a, true
			}
		}
	}
	return asset{}, false
}

// checksum renvoie l'empreinte SHA-256 attendue pour a : celle de GitHub, sinon celle
// du fichier de sommes publié avec la version (SHA2-256SUMS, checksums.sha256…).
func (r release) checksum(ctx context.Context, c *http.Client, a asset) (string, error) {
	if sum, ok := strings.CutPrefix(a.Digest, "sha256:"); ok && len(sum) == 64 {
		return sum, nil
	}
	sums, ok := r.pick(regexp.MustCompile(`(?i)^(sha2?-?256sums|checksums\.sha256)$`))
	if !ok {
		return "", errors.New("version publiée sans empreinte vérifiable")
	}
	res, err := get(ctx, c, sums.URL)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	return findSum(io.LimitReader(res.Body, 1<<20), a.Name)
}

// findSum lit un fichier « empreinte  nom » et renvoie l'empreinte de name.
func findSum(r io.Reader, name string) (string, error) {
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		f := strings.Fields(sc.Text())
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == name && len(f[0]) == 64 {
			return strings.ToLower(f[0]), nil
		}
	}
	return "", fmt.Errorf("pas d'empreinte pour %s", name)
}

func get(ctx context.Context, c *http.Client, url string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "hune")
	req.Header.Set("Accept", "application/vnd.github+json")
	res, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		res.Body.Close()
		return nil, fmt.Errorf("GitHub répond %s", res.Status)
	}
	return res, nil
}

func latest(ctx context.Context, c *http.Client, api string) (release, error) {
	var rel release
	res, err := get(ctx, c, api)
	if err != nil {
		return rel, err
	}
	defer res.Body.Close()
	err = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&rel)
	return rel, err
}

// fetch télécharge url dans dest (taille limitée) et vérifie l'empreinte SHA-256.
func fetch(ctx context.Context, c *http.Client, url, dest, sha string, limit int64) error {
	if err := os.MkdirAll(filepath.Dir(dest), 0o700); err != nil {
		return err
	}
	res, err := get(ctx, c, url)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	tmp := dest + ".part"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
	if err != nil {
		return err
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, limit))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil && !strings.EqualFold(hex.EncodeToString(h.Sum(nil)), sha) {
		err = errors.New("empreinte SHA-256 différente de celle publiée : fichier refusé")
	}
	if err != nil {
		os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, dest)
}

func exeName(name string) string {
	if runtime.GOOS == "windows" {
		return name + ".exe"
	}
	return name
}

// found renvoie le chemin de l'outil s'il est déjà là (dossier tools/ de Hune, puis PATH).
func found(dir, name string) string {
	p := filepath.Join(dir, exeName(name))
	if st, err := os.Stat(p); err == nil && st.Size() > 0 {
		return p
	}
	if p, err := exec.LookPath(name); err == nil {
		return p
	}
	return ""
}

var httpClient = &http.Client{Timeout: 15 * time.Minute}

const (
	ytdlpRelease = "https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest"
	denoRelease  = "https://api.github.com/repos/denoland/deno/releases/latest"
	// Le dépôt de BtbN a déménagé dans l'organisation FFmpeg-Builds (déc. 2026) :
	// les fichiers sont publiés sous la nouvelle adresse, on accepte encore l'ancienne.
	ffmpegRelease = "https://api.github.com/repos/FFmpeg-Builds/FFmpeg-Builds/releases/tags/latest"
)

// installYtdlp télécharge yt-dlp (un seul fichier exécutable) pour ce système.
func installYtdlp(ctx context.Context, dir string) (string, error) {
	name := map[string]string{"windows": "yt-dlp.exe", "linux": "yt-dlp_linux", "darwin": "yt-dlp_macos"}[runtime.GOOS]
	if name == "" || (runtime.GOARCH != "amd64" && runtime.GOOS != "darwin") {
		return "", errors.New("installe yt-dlp toi-même sur ce système (https://github.com/yt-dlp/yt-dlp)")
	}
	rel, err := latest(ctx, httpClient, ytdlpRelease)
	if err != nil {
		return "", err
	}
	a, ok := rel.pick(regexp.MustCompile("^" + regexp.QuoteMeta(name) + "$"))
	if !ok || !strings.HasPrefix(a.URL, "https://github.com/yt-dlp/yt-dlp/releases/download/") || a.Size > 100<<20 {
		return "", errors.New("yt-dlp introuvable dans la dernière version")
	}
	sha, err := rel.checksum(ctx, httpClient, a)
	if err != nil {
		return "", err
	}
	dest := filepath.Join(dir, exeName("yt-dlp"))
	return dest, fetch(ctx, httpClient, a.URL, dest, sha, 100<<20)
}

// Builds Windows de ffmpeg : la dernière version stable d'abord, sinon la branche principale.
var ffmpegAssets = []*regexp.Regexp{
	regexp.MustCompile(`^ffmpeg-n[0-9.]+-latest-win64-gpl-[0-9.]+\.zip$`),
	regexp.MustCompile(`^ffmpeg-master-latest-win64-gpl\.zip$`),
}

// installFFmpeg télécharge ffmpeg pour Windows (archive .zip, on n'en garde que ffmpeg.exe).
// Sur Linux et macOS, ffmpeg s'installe avec le gestionnaire de paquets.
func installFFmpeg(ctx context.Context, dir string) (string, error) {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		return "", errors.New("installe ffmpeg (par exemple : sudo apt install ffmpeg), puis réessaie")
	}
	rel, err := latest(ctx, httpClient, ffmpegRelease)
	if err != nil {
		return "", err
	}
	a, ok := rel.pick(ffmpegAssets...)
	if !ok || !ffmpegURL(a.URL) || a.Size > 600<<20 {
		return "", errors.New("ffmpeg introuvable dans la dernière version")
	}
	sha, err := rel.checksum(ctx, httpClient, a)
	if err != nil {
		return "", err
	}
	archive := filepath.Join(dir, "ffmpeg.zip")
	if err := fetch(ctx, httpClient, a.URL, archive, sha, 600<<20); err != nil {
		return "", err
	}
	defer os.Remove(archive)
	dest := filepath.Join(dir, "ffmpeg.exe")
	return dest, unzipOne(archive, "/bin/ffmpeg.exe", dest)
}

// installDeno télécharge deno pour Windows (archive .zip qui ne contient que deno.exe).
func installDeno(ctx context.Context, dir string) (string, error) {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		return "", errors.New("installe deno (https://deno.com), puis réessaie")
	}
	rel, err := latest(ctx, httpClient, denoRelease)
	if err != nil {
		return "", err
	}
	a, ok := rel.pick(regexp.MustCompile(`^deno-x86_64-pc-windows-msvc\.zip$`))
	if !ok || !strings.HasPrefix(a.URL, "https://github.com/denoland/deno/releases/download/") || a.Size > 200<<20 {
		return "", errors.New("deno introuvable dans la dernière version")
	}
	sha, err := rel.checksum(ctx, httpClient, a)
	if err != nil {
		return "", err
	}
	archive := filepath.Join(dir, "deno.zip")
	if err := fetch(ctx, httpClient, a.URL, archive, sha, 200<<20); err != nil {
		return "", err
	}
	defer os.Remove(archive)
	dest := filepath.Join(dir, "deno.exe")
	return dest, unzipOne(archive, "deno.exe", dest)
}

// ytdlpMaxAge : YouTube et TikTok changent souvent, un vieux yt-dlp finit par ne plus marcher.
const ytdlpMaxAge = 14 * 24 * time.Hour

// Tool renvoie le chemin de "yt-dlp", "ffmpeg" ou "deno" pour un autre module (page « Outils »),
// et l'installe s'il manque. Le yt-dlp rangé par Hune est remplacé quand il est trop vieux.
func (m *Module) Tool(ctx context.Context, name string, step func(string)) (string, error) {
	if p := found(m.toolsDir, name); p != "" {
		if name != "yt-dlp" || filepath.Dir(p) != filepath.Clean(m.toolsDir) {
			return p, nil
		}
		if st, err := os.Stat(p); err != nil || time.Since(st.ModTime()) < ytdlpMaxAge {
			return p, nil
		}
		m.install.Lock()
		defer m.install.Unlock()
		step("mise à jour de yt-dlp…")
		if fresh, err := installYtdlp(ctx, m.toolsDir); err == nil {
			return fresh, nil
		}
		return p, nil // pas de réseau, ou yt-dlp déjà en cours d'utilisation : on garde l'ancien
	}
	step("installation de " + name + " (une seule fois)…")
	return m.tool(ctx, nil, name)
}

// ytdlp : le même, pour les VOD Twitch de l'éditeur.
func (m *Module) ytdlp(ctx context.Context, j *Job) (string, error) {
	return m.Tool(ctx, "yt-dlp", func(step string) { m.update(j, step, -1) })
}

// ffmpegURL : le fichier vient bien de la page Releases officielle des builds de ffmpeg.
func ffmpegURL(u string) bool {
	for _, p := range []string{"https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/", "https://github.com/BtbN/FFmpeg-Builds/releases/download/"} {
		if strings.HasPrefix(u, p) {
			return true
		}
	}
	return false
}

// unzipOne sort de l'archive le fichier dont le chemin se termine par suffix.
func unzipOne(archive, suffix, dest string) error {
	zr, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer zr.Close()
	for _, f := range zr.File {
		if !strings.HasSuffix(f.Name, suffix) {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		defer rc.Close()
		tmp := dest + ".part"
		out, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
		if err != nil {
			return err
		}
		_, err = io.Copy(out, io.LimitReader(rc, 400<<20))
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			os.Remove(tmp)
			return err
		}
		return os.Rename(tmp, dest)
	}
	return fmt.Errorf("%s absent de l'archive", suffix)
}
