package live

import (
	"context"
	"encoding/base64"
	"errors"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

func validPage(s string) bool {
	u, err := url.Parse(s)
	return err == nil && u.Host != "" && (u.Scheme == "https" || u.Scheme == "http") && len(s) < 2000
}

var imageExt = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "image/gif": ".gif", "image/webp": ".webp"}

// saveImage range l'image choisie à côté des réglages : OBS la relit à chaque démarrage.
func (m *Module) saveImage(data string) (string, error) {
	b, err := base64.StdEncoding.DecodeString(data)
	if err != nil {
		return "", errors.New("image illisible")
	}
	ext := imageExt[http.DetectContentType(b)]
	if ext == "" {
		return "", errors.New("format d’image non géré : choisis un PNG, JPG, GIF ou WebP")
	}
	dir := filepath.Join(filepath.Dir(m.path), "obs-images")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", errors.New("impossible d’enregistrer l’image")
	}
	file := filepath.Join(dir, newID()+ext)
	if err := os.WriteFile(file, b, 0o600); err != nil {
		return "", errors.New("impossible d’enregistrer l’image")
	}
	return file, nil
}

// plugLocal lit les réglages d'OBS sur ce PC et les garde.
func (m *Module) plugLocal(running bool) error {
	addr, password, err := localOBS(obsConfigPath(), running)
	if err != nil {
		return err
	}
	m.mu.Lock()
	m.s.OBSAddr, m.s.OBSPassword = addr, password
	err = m.saveLocked()
	m.obsStats, m.obsErr = nil, ""
	m.mu.Unlock()
	if err != nil {
		return errors.New("impossible d’enregistrer les réglages")
	}
	m.obs.Configure(addr, password)
	m.view.Configure(addr, password)
	return nil
}

// running : OBS est-il ouvert ? Lire tous les programmes coûte un peu, la réponse sert 4 s.
func (m *Module) running(ctx context.Context) bool {
	m.mu.Lock()
	run, fresh := m.obsRun, time.Since(m.obsRunAt) <= 4*time.Second
	m.mu.Unlock()
	if fresh {
		return run
	}
	run = obsRunning(ctx) // sans le verrou : les autres pages n'attendent pas cette lecture
	m.mu.Lock()
	defer m.mu.Unlock()
	m.obsRun, m.obsRunAt = run, time.Now()
	return run
}

// canQuit : fermer OBS couperait un live ou un enregistrement en cours.
func (m *Module) canQuit(ctx context.Context) error {
	for request, why := range map[string]string{
		"GetStreamStatus": "tu es en live : arrête-le avant de fermer OBS",
		"GetRecordStatus": "OBS enregistre : arrête l’enregistrement avant de le fermer",
	} {
		var v struct {
			Active bool `json:"outputActive"`
		}
		if err := m.obs.Request(ctx, request, nil, &v); err != nil {
			return err // sans réponse, on ne sait pas : on ne ferme pas
		}
		if v.Active {
			return errors.New(why)
		}
	}
	return nil
}

func (m *Module) sceneRoutes(add func(string, http.HandlerFunc)) {
	fail := func(w http.ResponseWriter, err error) { httpx.Error(w, http.StatusBadGateway, err.Error()) }
	done := func(w http.ResponseWriter, err error) {
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}

	m.videoRoutes(add)
	add("GET /api/live/obs", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		offline := m.obsErr
		if m.s.OBSAddr == "" {
			offline = "OBS n’est pas branché"
		}
		here := onThisPC(m.s.OBSAddr)
		m.mu.Unlock()
		st := OBSState{Scenes: []Scene{}, Sounds: []Sound{}, Transitions: []string{}, Kinds: []string{}, Cuts: []string{}, Favorites: m.favorites()}
		if offline != "" { // Run réessaie toutes les 5 s : inutile d'attendre OBS ici
			st.Error, st.Running = offline, m.running(r.Context())
			httpx.JSON(w, st)
			return
		}
		full, err := m.obs.State(r.Context())
		if err != nil {
			st.Error = err.Error()
			httpx.JSON(w, st)
			return
		}
		full.Video, full.Favorites = m.hasVideo(r.Context()), st.Favorites
		if here {
			full.Window = obsWindow()
		}
		httpx.JSON(w, full)
	})
	add("GET /api/live/obs/shot", func(w http.ResponseWriter, r *http.Request) {
		width, _ := strconv.Atoi(r.URL.Query().Get("w"))
		img, err := m.view.Shot(r.Context(), r.URL.Query().Get("scene"), width)
		if err != nil {
			fail(w, err)
			return
		}
		httpx.JSON(w, map[string]string{"image": img})
	})
	// Une image de l'aperçu animé. La page demande la suivante quand celle-ci est affichée :
	// rien ne s'accumule, et un PC lent reçoit simplement moins d'images (web : pace.ts).
	add("GET /api/live/obs/frame", func(w http.ResponseWriter, r *http.Request) {
		width, _ := strconv.Atoi(r.URL.Query().Get("w"))
		data, err := m.view.Shot(r.Context(), r.URL.Query().Get("scene"), width)
		if err != nil {
			fail(w, err)
			return
		}
		_, b64, _ := strings.Cut(data, ",")
		img, err := base64.StdEncoding.DecodeString(b64)
		if err != nil {
			fail(w, errors.New("image illisible"))
			return
		}
		m.mu.Lock()
		busy := time.Now().Before(m.busyUntil)
		m.mu.Unlock()
		if busy {
			w.Header().Set("X-Obs-Busy", "1")
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(img)
	})
	// La fenêtre d'aperçu d'OBS lui-même : aussi fluide que dans OBS, sans image à fabriquer.
	add("POST /api/live/obs/projector", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string `json:"scene"`
		}
		if httpx.Decode(w, r, 4096, &in) {
			done(w, m.obs.Request(r.Context(), "OpenSourceProjector", map[string]any{"sourceName": in.Scene, "monitorIndex": -1}, nil))
		}
	})
	add("GET /api/live/obs/source", func(w http.ResponseWriter, r *http.Request) {
		d, err := m.obs.Detail(r.Context(), r.URL.Query().Get("name"))
		if err != nil {
			fail(w, err)
			return
		}
		httpx.JSON(w, d)
	})
	add("POST /api/live/obs/connect", func(w http.ResponseWriter, r *http.Request) {
		running := obsRunning(r.Context())
		if err := m.plugLocal(running); err != nil {
			fail(w, err)
			return
		}
		if !running {
			httpx.JSON(w, map[string]string{"message": "C’est réglé. Lance OBS : tes scènes apparaîtront ici."})
			return
		}
		if err := m.obs.Request(r.Context(), "GetVersion", nil, nil); err != nil {
			fail(w, err)
			return
		}
		httpx.JSON(w, map[string]string{"message": "OBS est branché."})
	})
	// Lancer OBS, en activant au passage la liaison : c'est le bon moment, il est fermé.
	add("POST /api/live/obs/launch", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Show bool `json:"show"` // avec sa fenêtre ; sinon caché près de l'horloge
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		if obsRunning(r.Context()) {
			fail(w, errors.New("OBS est déjà ouvert : clique sur « Brancher OBS »"))
			return
		}
		m.mu.Lock()
		addr := m.s.OBSAddr
		m.mu.Unlock()
		// La liaison échoue au tout premier lancement d'OBS : ses réglages n'existent pas encore,
		// et il pose ses questions de départ. Il s'ouvre alors avec sa fenêtre.
		// Un OBS branché à la main sur un autre PC garde son adresse.
		plugged := addr != "" && !onThisPC(addr) || m.plugLocal(false) == nil
		hidden, err := launchOBS(plugged && !in.Show)
		if err != nil {
			fail(w, err)
			return
		}
		m.mu.Lock()
		m.obsRunAt = time.Time{}
		m.mu.Unlock()
		msg := "OBS s’ouvre : tes scènes arrivent dans quelques secondes."
		switch {
		case !plugged:
			msg = "OBS s’ouvre. Si tes scènes n’apparaissent pas, ferme-le puis clique sur « Lancer OBS »."
		case hidden:
			msg = "OBS démarre, caché près de l’horloge : tes scènes arrivent dans quelques secondes."
		}
		httpx.JSON(w, map[string]string{"message": msg})
	})
	// Montrer ou cacher la fenêtre d'OBS. Le live continue dans les deux cas.
	add("POST /api/live/obs/window", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Show bool `json:"show"`
		}
		if httpx.Decode(w, r, 1024, &in) {
			done(w, showOBS(in.Show))
		}
	})
	add("POST /api/live/obs/quit", func(w http.ResponseWriter, r *http.Request) {
		if err := m.canQuit(r.Context()); err != nil {
			fail(w, err)
			return
		}
		m.stopVideo(r.Context())
		m.obs.Rest(15 * time.Second)
		m.view.Rest(15 * time.Second)
		err := closeOBS()
		if err != nil { // OBS est resté ouvert : on s'y rebranche
			m.obs.Rest(0)
			m.view.Rest(0)
		}
		done(w, err)
		m.mu.Lock()
		m.obsRunAt = time.Time{}
		m.mu.Unlock()
	})
	add("POST /api/live/obs/switch", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string `json:"scene"`
		}
		if httpx.Decode(w, r, 4096, &in) {
			done(w, m.obs.Request(r.Context(), "SetCurrentProgramScene", map[string]any{"sceneName": in.Scene}, nil))
		}
	})
	add("POST /api/live/obs/scenes", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Template string `json:"template"` // ou "pack" : les cinq scènes de départ
			Name     string `json:"name"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		if len([]rune(in.Name)) > 60 {
			httpx.Error(w, http.StatusBadRequest, "nom trop long")
			return
		}
		list := []string{in.Template}
		if in.Template == "pack" {
			// OBS insère chaque nouvelle scène juste après celle affichée : on part de la dernière.
			list, in.Name = slices.Clone(starterPack), ""
			slices.Reverse(list)
		}
		created, warnings := []string{}, []string{}
		for _, t := range list {
			name, warn, err := m.obs.CreateScene(r.Context(), t, in.Name)
			if err != nil {
				fail(w, err)
				return
			}
			created, warnings = append(created, name), append(warnings, warn...)
		}
		httpx.JSON(w, map[string]any{"scenes": created, "warnings": warnings})
	})
	add("PUT /api/live/obs/scenes", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string `json:"scene"`
			Name  string `json:"name"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		name := strings.TrimSpace(in.Name)
		if name == "" || len([]rune(name)) > 60 {
			httpx.Error(w, http.StatusBadRequest, "donne un nom à la scène (60 caractères au plus)")
			return
		}
		err := m.obs.Request(r.Context(), "SetSceneName", map[string]any{"sceneName": in.Scene, "newSceneName": name}, nil)
		if err == nil {
			m.renameFavorite(in.Scene, name)
			if m.OnSceneRenamed != nil {
				m.OnSceneRenamed(in.Scene, name)
			}
		}
		done(w, err)
	})
	add("DELETE /api/live/obs/scenes", func(w http.ResponseWriter, r *http.Request) {
		done(w, m.obs.RemoveScene(r.Context(), r.URL.Query().Get("scene")))
	})
	add("POST /api/live/obs/items", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string    `json:"scene"`
			Kind  string    `json:"kind"`
			Text  string    `json:"text"`
			URL   string    `json:"url"`
			Image string    `json:"image"` // base64
			Chat  *ChatLook `json:"chat"`
		}
		if !httpx.Decode(w, r, 15<<20, &in) {
			return
		}
		n := NewItem{Kind: in.Kind, Text: in.Text, URL: in.URL}
		switch in.Kind {
		case "text":
			if strings.TrimSpace(in.Text) == "" || len([]rune(in.Text)) > 500 {
				httpx.Error(w, http.StatusBadRequest, "écris un texte (500 caractères au plus)")
				return
			}
		case "web":
			if !validPage(in.URL) {
				httpx.Error(w, http.StatusBadRequest, "adresse invalide : elle doit commencer par https://")
				return
			}
		case "image":
			file, err := m.saveImage(in.Image)
			if err != nil {
				httpx.Error(w, http.StatusBadRequest, err.Error())
				return
			}
			n.File = file
		case "chat":
			if in.Chat != nil {
				if !in.Chat.valid() {
					httpx.Error(w, http.StatusBadRequest, "réglage du chat invalide")
					return
				}
				n.Chat = *in.Chat
			}
		case "screen", "game", "window", "webcam", "challenge":
		default:
			httpx.Error(w, http.StatusBadRequest, "élément inconnu")
			return
		}
		a, err := m.obs.Add(r.Context(), in.Scene, n)
		if err != nil {
			if n.File != "" && a.ID == 0 {
				_ = os.Remove(n.File)
			}
			fail(w, err)
			return
		}
		httpx.JSON(w, a)
	})
	add("PUT /api/live/obs/items", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string `json:"scene"`
			ID    int    `json:"id"`
			ItemChange
		}
		if !httpx.Decode(w, r, 15<<20, &in) {
			return
		}
		if in.Behind != nil && in.Behind.Image != "" {
			file, err := m.saveImage(in.Behind.Image)
			if err != nil {
				httpx.Error(w, http.StatusBadRequest, err.Error())
				return
			}
			in.Behind.file = file
		}
		err := m.obs.Change(r.Context(), in.Scene, in.ID, in.ItemChange)
		if err != nil && in.Behind != nil {
			m.dropUnused(r.Context(), in.Behind.file)
		}
		done(w, err)
	})
	add("DELETE /api/live/obs/items", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.URL.Query().Get("id"))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "élément inconnu")
			return
		}
		done(w, m.obs.RemoveItem(r.Context(), r.URL.Query().Get("scene"), id))
	})
	add("PUT /api/live/obs/sound", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Name   string   `json:"name"`
			Muted  *bool    `json:"muted"`
			Volume *float64 `json:"volume"`
			Device any      `json:"device"` // micro, casque, enceintes
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		var err error
		if in.Volume != nil {
			err = m.obs.Request(r.Context(), "SetInputVolume", map[string]any{"inputName": in.Name, "inputVolumeMul": volumeMul(*in.Volume)}, nil)
		}
		if err == nil && in.Muted != nil {
			err = m.obs.Request(r.Context(), "SetInputMute", map[string]any{"inputName": in.Name, "inputMuted": *in.Muted}, nil)
		}
		if err == nil && in.Device != nil {
			err = m.obs.Choose(r.Context(), in.Name, in.Device)
		}
		done(w, err)
	})
	add("PUT /api/live/obs/transition", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Name string `json:"name"`
		}
		if httpx.Decode(w, r, 4096, &in) {
			done(w, m.obs.Request(r.Context(), "SetCurrentSceneTransition", map[string]any{"transitionName": in.Name}, nil))
		}
	})
}
