package live

// Préparer un live à l'avance : les scènes favorites (l'étoile dans HUNE Studio) et la description.
//
// Twitch n'a pas de description pour un live, seulement un titre et une catégorie. Celle de Hune
// part donc avec l'annonce Discord du prochain live, puis elle est oubliée.

import (
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

const (
	maxDescription = 500
	// Une description écrite hier n'annonce pas le live d'aujourd'hui.
	descriptionFor = 24 * time.Hour
	maxFavorites   = 50
)

// Description : quelques mots pour le prochain live, avec leur heure.
type Description struct {
	Text string    `json:"text"`
	At   time.Time `json:"at"`
}

func (d Description) current(now time.Time) string {
	if d.Text == "" || now.Sub(d.At) > descriptionFor {
		return ""
	}
	return d.Text
}

// withDescription pose la description dans l'annonce : à la place de {description}, sinon à la fin.
func withDescription(message, description string) string {
	if strings.Contains(message, "{description}") {
		return strings.TrimSpace(strings.ReplaceAll(message, "{description}", description))
	}
	if description == "" {
		return message
	}
	return message + "\n\n" + description
}

// setFavorite ajoute ou retire une scène des favorites, dans l'ordre où on les a choisies.
func (m *Module) setFavorite(scene string, on bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := slices.DeleteFunc(slices.Clone(m.s.Favorites), func(s string) bool { return s == scene })
	if on {
		list = append(list, scene)
	}
	m.s.Favorites = list[:min(len(list), maxFavorites)]
	return m.saveLocked()
}

// renameFavorite garde l'étoile d'une scène qui change de nom dans Hune.
func (m *Module) renameFavorite(from, to string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if i := slices.Index(m.s.Favorites, from); i >= 0 {
		m.s.Favorites = slices.Clone(m.s.Favorites)
		m.s.Favorites[i] = to
		_ = m.saveLocked()
	}
}

func (m *Module) favorites() []string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]string{}, m.s.Favorites...)
}

func (m *Module) planRoutes(add func(string, http.HandlerFunc)) {
	add("PUT /api/live/obs/favorite", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Scene string `json:"scene"`
			On    bool   `json:"on"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		if in.Scene == "" {
			httpx.Error(w, http.StatusBadRequest, "scène inconnue")
			return
		}
		if err := m.setFavorite(in.Scene, in.On); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("PUT /api/live/description", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Description string `json:"description"`
		}
		if !httpx.Decode(w, r, 8192, &in) {
			return
		}
		text := strings.TrimSpace(in.Description)
		if len([]rune(text)) > maxDescription {
			httpx.Error(w, http.StatusBadRequest, "description trop longue (500 caractères au plus)")
			return
		}
		m.mu.Lock()
		m.desc = Description{Text: text, At: time.Now().UTC()}
		err := m.saveLocked()
		m.mu.Unlock()
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
