package editor

// Lecture d'une VOD Twitch sans la télécharger. yt-dlp donne l'adresse de la liste de
// lecture HLS (un fichier .m3u8 qui liste des milliers de petits morceaux de quelques
// secondes). La page la lit avec hls.js à travers l'agent (relay), et à l'export ffmpeg
// ouvre directement cette liste : avec -ss il saute au bon morceau, donc seuls les
// passages gardés sont téléchargés.

import (
	"context"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// stream : une adresse de lecture et sa date limite (Twitch les signe pour un temps limité).
type stream struct {
	url     string
	expires time.Time
}

// Noms de fichiers d'une liste de lecture de VOD : index-dvr.m3u8, 0.ts, 12-muted.ts, init-0.mp4…
var hlsFile = regexp.MustCompile(`^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}$`)

// Qualité de l'aperçu : 720p au plus, pour que la lecture démarre vite. L'export prend l'original.
const (
	previewFormat = "best[height<=720]/best"
	exportFormat  = "best"
)

// streamURL renvoie l'adresse .m3u8 de la VOD (gardée 1 h, puis redemandée à yt-dlp).
func (m *Module) streamURL(ctx context.Context, j *Job, id string, preview bool) (string, error) {
	format := exportFormat
	if preview {
		format = previewFormat
	}
	key := id + "|" + format
	m.mu.Lock()
	s, ok := m.streams[key]
	m.mu.Unlock()
	if ok && time.Now().Before(s.expires) {
		return s.url, nil
	}
	ytdlp, err := m.tool(ctx, j, "yt-dlp")
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	var u string
	err = runTool(ctx, ytdlp, []string{"-g", "--no-playlist", "--no-warnings", "-f", format, "https://www.twitch.tv/videos/" + id}, func(l string) {
		if l = strings.TrimSpace(l); u == "" && (strings.HasPrefix(l, "https://") || strings.HasPrefix(l, "http://")) {
			u = l
		}
	})
	if err != nil {
		return "", errors.New("Twitch : " + err.Error())
	}
	if u == "" || strings.ContainsAny(u, "\r\n ") {
		return "", errors.New("Twitch n'a pas donné d'adresse de lecture pour cette VOD")
	}
	m.mu.Lock()
	m.streams[key] = stream{url: u, expires: time.Now().Add(time.Hour)}
	m.mu.Unlock()
	return u, nil
}

var relayClient = &http.Client{Timeout: 60 * time.Second}

// relay recopie un fichier de Twitch vers la page (liste de lecture ou morceau vidéo).
func relay(w http.ResponseWriter, r *http.Request, url string) {
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, url, nil)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	req.Header.Set("User-Agent", "hune")
	res, err := relayClient.Do(req)
	if err != nil {
		http.Error(w, "Twitch injoignable", http.StatusBadGateway)
		return
	}
	defer res.Body.Close()
	ctype := res.Header.Get("Content-Type")
	switch {
	case strings.HasSuffix(url, ".m3u8"):
		ctype = "application/vnd.apple.mpegurl"
	case strings.HasSuffix(url, ".ts"):
		ctype = "video/mp2t"
	case ctype == "":
		ctype = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ctype)
	w.Header().Set("Cache-Control", "private, max-age=300")
	if n := res.Header.Get("Content-Length"); n != "" {
		w.Header().Set("Content-Length", n)
	}
	w.WriteHeader(res.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(res.Body, 64<<20))
}
