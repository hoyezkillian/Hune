package toolbox

import (
	"context"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

// Récupérer une vidéo YouTube ou TikTok en .mp4, avec yt-dlp.
//
// Réservé à ses propres vidéos ou à celles qu'on a le droit de récupérer : la page le demande,
// et l'agent refuse sans cette confirmation. Aucun compte ni cookie n'est utilisé : une vidéo
// privée, réservée aux abonnés ou protégée (DRM) reste donc inaccessible, et c'est voulu.
//
// Absent de la version du Microsoft Store : YouTube interdit le téléchargement dans ses règles,
// et le Store peut refuser une appli pour ça.

// videoLink vérifie l'adresse : seulement https, YouTube et TikTok.
func videoLink(raw string) (u *url.URL, youtube bool, err error) {
	u, err = url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.User != nil || u.Port() != "" {
		return nil, false, errors.New("ce n’est pas un lien : il commence par https://")
	}
	u.Scheme = "https"
	h := strings.ToLower(u.Hostname())
	for _, site := range []string{"youtube.com", "youtu.be"} {
		if h == site || strings.HasSuffix(h, "."+site) {
			return u, true, nil
		}
	}
	if h == "tiktok.com" || strings.HasSuffix(h, ".tiktok.com") {
		return u, false, nil
	}
	return nil, false, errors.New("Hune ne lit que les liens YouTube et TikTok")
}

// linkArgs : h264 et aac en 1080p au plus, ce que tous les lecteurs savent lire.
// --use-extractors limite yt-dlp aux pages d'une seule vidéo de ces deux sites.
func linkArgs(link, dir, ffmpeg, deno string) []string {
	a := []string{"--ignore-config", "--no-cache-dir", "--newline", "--no-playlist", "--no-mtime", "--no-warnings",
		"--use-extractors", "youtube,youtubeytbe,youtube:truncated_url,tiktok,vm.tiktok",
		"--match-filters", "!is_live", "--concurrent-fragments", "4",
		"-S", "vcodec:h264,res:1080,acodec:aac", "--merge-output-format", "mp4", "--remux-video", "mp4",
		"--ffmpeg-location", ffmpeg, "--windows-filenames", "-o", filepath.Join(dir, "%(title).80B.%(ext)s")}
	if deno != "" {
		a = append(a, "--js-runtimes", "deno:"+deno)
	}
	return append(a, "--", link)
}

var rePercent = regexp.MustCompile(`^\[download\]\s+([0-9.]+)%`)

// linkError traduit les refus les plus courants de yt-dlp.
func linkError(err error) error {
	s := strings.ToLower(err.Error())
	for _, c := range [][2]string{
		{"private", "cette vidéo est privée. Récupère-la depuis ton compte, sur le site"},
		{"sign in to confirm your age", "cette vidéo est réservée aux adultes connectés : Hune ne se connecte à aucun compte"},
		{"not a bot", "YouTube bloque les téléchargements depuis ta connexion pour l’instant. Réessaie plus tard"},
		{"members-only", "cette vidéo est réservée aux membres de la chaîne"},
		{"drm", "cette vidéo est protégée contre la copie"},
		{"your ip address is blocked", "TikTok refuse de donner cette vidéo. Vérifie le lien : elle est peut-être supprimée ou privée"},
		{"unavailable", "cette vidéo n’existe plus ou n’est pas visible en France"},
		{"no suitable extractor", "ce lien ne mène pas à une vidéo : ouvre la vidéo, puis copie son adresse"},
		{"unsupported url", "ce lien ne mène pas à une vidéo : ouvre la vidéo, puis copie son adresse"},
	} {
		if strings.Contains(s, c[0]) {
			return errors.New(c[1])
		}
	}
	return errors.New("le site n’a pas donné la vidéo (" + strings.TrimPrefix(err.Error(), "ERROR: ") + ")")
}

func (m *Module) link(raw string, allowed bool) (Job, error) {
	if winstore.Active() { // la page n'affiche pas la carte
		return Job{}, errors.New("cette fonction n’est pas dans la version du Microsoft Store")
	}
	u, youtube, err := videoLink(raw)
	if err != nil {
		return Job{}, err
	}
	if !allowed {
		return Job{}, errors.New("confirme d’abord que tu as le droit de récupérer cette vidéo")
	}
	site := "TikTok"
	if youtube {
		site = "YouTube"
	}
	return m.start("link", "Vidéo "+site, nil, false, func(ctx context.Context, j *Job, dir string) (result, error) {
		ffmpeg, err := m.tool(ctx, j, "ffmpeg")
		if err != nil {
			return result{}, err
		}
		deno := ""
		if youtube {
			if deno, err = m.tool(ctx, j, "deno"); err != nil {
				return result{}, err
			}
		}
		ytdlp, err := m.tool(ctx, j, "yt-dlp")
		if err != nil {
			return result{}, err
		}
		m.update(j, "recherche de la vidéo…", 0)
		if err := run(ctx, dir, ytdlp, linkArgs(u.String(), dir, ffmpeg, deno), func(l string) {
			if p := rePercent.FindStringSubmatch(strings.TrimSpace(l)); p != nil {
				v, _ := strconv.ParseFloat(p[1], 64)
				m.update(j, "téléchargement…", v/100*0.98)
			}
		}); err != nil {
			if ctx.Err() != nil {
				return result{}, ctx.Err()
			}
			return result{}, linkError(err)
		}
		files, _ := os.ReadDir(dir)
		for _, f := range files {
			if strings.EqualFold(filepath.Ext(f.Name()), ".mp4") {
				m.mu.Lock()
				j.Title = stem(f.Name())
				m.mu.Unlock()
				return result{path: filepath.Join(dir, f.Name()), name: f.Name()}, nil
			}
		}
		return result{}, errors.New("aucune vidéo derrière ce lien (live en cours, ou simple diaporama de photos)")
	}), nil
}
