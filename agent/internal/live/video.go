package live

// La vraie vidéo d'OBS dans la page. OBS sait se faire passer pour une webcam (« caméra
// virtuelle ») : le navigateur la lit comme n'importe quelle caméra, à la qualité et au rythme
// du live, sans image à compresser une par une. Elle montre la scène affichée ; une scène qu'on
// prépare passe par les images de scenes_routes.go.

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

// videoIdle : sans page qui la regarde, Hune éteint la caméra virtuelle qu'il a allumée.
const videoIdle = 2 * time.Minute

type videoState struct {
	ours bool      // allumée par Hune : une caméra allumée par l'utilisateur n'est jamais éteinte
	seen time.Time // dernière page qui la regardait
}

// hasVideo : la page peut lire cette caméra si OBS est sur ce PC et sait en créer une.
func (m *Module) hasVideo(ctx context.Context) bool {
	m.mu.Lock()
	addr := m.s.OBSAddr
	m.mu.Unlock()
	return onThisPC(addr) && m.obs.Request(ctx, "GetVirtualCamStatus", nil, nil) == nil
}

// watchVideo allume la caméra virtuelle au besoin. La page rappelle toutes les 10 s tant
// qu'elle regarde. busy : OBS peine en plein live, la vidéo attendra.
func (m *Module) watchVideo(ctx context.Context) (busy bool, err error) {
	m.mu.Lock()
	busy = time.Now().Before(m.busyUntil)
	m.mu.Unlock()
	if busy {
		m.stopVideo(ctx)
		return true, nil
	}
	var v struct {
		Active bool `json:"outputActive"`
	}
	if err := m.obs.Request(ctx, "GetVirtualCamStatus", nil, &v); err != nil {
		return false, err
	}
	if !v.Active {
		if err := m.obs.Request(ctx, "StartVirtualCam", nil, nil); err != nil {
			return false, errors.New("OBS n’a pas pu allumer sa caméra virtuelle")
		}
	}
	m.mu.Lock()
	m.video.ours = m.video.ours || !v.Active
	m.video.seen = time.Now()
	m.mu.Unlock()
	return false, nil
}

// stopVideo éteint la caméra virtuelle si c'est Hune qui l'a allumée.
func (m *Module) stopVideo(ctx context.Context) {
	m.mu.Lock()
	ours := m.video.ours
	m.video.ours = false
	m.mu.Unlock()
	if ours {
		_ = m.obs.Request(ctx, "StopVirtualCam", nil, nil)
	}
}

func (m *Module) checkVideo(ctx context.Context) {
	m.mu.Lock()
	idle := time.Since(m.video.seen) > videoIdle || time.Now().Before(m.busyUntil)
	m.mu.Unlock()
	if idle {
		m.stopVideo(ctx)
	}
}

func (m *Module) videoRoutes(add func(string, http.HandlerFunc)) {
	add("POST /api/live/obs/video", func(w http.ResponseWriter, r *http.Request) {
		busy, err := m.watchVideo(r.Context())
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, map[string]bool{"busy": busy})
	})
}
