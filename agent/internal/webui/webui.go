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
			_, _ = w.Write([]byte("Interface non incluse dans ce binaire.\nConstruis-la avec scripts/build.sh, ou télécharge le .exe depuis la page Releases du dépôt.\n"))
		})
	}

	var cfg []byte
	if token == "" {
		cfg, _ = json.Marshal(map[string]bool{"login": true})
	} else {
		cfg, _ = json.Marshal(map[string]string{"token": token})
	}
	script := []byte("<script>window.__HUNE__=" + string(cfg) + "</script>")
	page := bytes.Replace(index, []byte("</head>"), append(script, []byte("</head>")...), 1)

	static := http.FileServerFS(dist)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/index.html" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Cache-Control", "no-store") // la page contient le jeton : jamais en cache
			_, _ = w.Write(page)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		static.ServeHTTP(w, r)
	})
}
