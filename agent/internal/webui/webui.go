// Package webui embarque l'interface (web/dist) dans le binaire de l'agent.
// Résultat : un seul fichier .exe qui contient à la fois l'agent ET le dashboard.
//
// Le dossier dist/ est rempli par le build (voir scripts/build.sh et la CI) :
// on y copie le contenu de web/dist avant `go build`.
package webui

import (
	"bytes"
	"embed"
	"encoding/json"
	"io/fs"
	"mime"
	"net/http"
	"strings"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/winstore"
)

//go:embed all:dist
var files embed.FS

// Handler sert l'interface. Dans index.html, on injecte le jeton (window.__HUNE__)
// pour que la page puisse appeler l'API sans rien configurer.
// token vide = mode mot de passe : la page ne reçoit aucun secret et affiche la connexion.
// Le manifeste de l'appli installable : Go ne connaît pas l'extension .webmanifest.
func init() { _ = mime.AddExtensionType(".webmanifest", "application/manifest+json") }

// Fonts : les polices de HUNE Editor (web/public/fonts, copiées dans dist/fonts au build).
func Fonts() fs.FS {
	sub, err := fs.Sub(files, "dist/fonts")
	if err != nil {
		return nil
	}
	return sub
}

func Handler(token string) http.Handler {
	dist, _ := fs.Sub(files, "dist")
	index, err := fs.ReadFile(dist, "index.html")
	if err != nil {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(i18n.T("Interface non incluse dans ce binaire.\nConstruis-la avec scripts/build.sh, ou télécharge le .exe depuis la page Releases du dépôt.\n")))
		})
	}

	// La langue peut changer pendant que Hune tourne : la page est refaite à chaque demande.
	page := func() []byte {
		cfg := map[string]any{"lang": i18n.Lang()}
		if token == "" {
			cfg["login"] = true
		} else {
			cfg["token"] = token
		}
		if winstore.Active() {
			cfg["store"] = true // la page cache ce que le Microsoft Store n'autorise pas
		}
		b, _ := json.Marshal(cfg)
		return bytes.Replace(index, []byte("</head>"), []byte("<script>window.__HUNE__="+string(b)+"</script></head>"), 1)
	}

	static := http.FileServerFS(dist)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store") // la page contient le jeton : jamais en cache
			_, _ = w.Write(page())
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		static.ServeHTTP(w, r)
	})
}
