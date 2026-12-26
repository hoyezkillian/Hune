package twitch

import (
	"context"
	"net/url"
	"strings"
	"time"
)

type helixGame struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	BoxArt string `json:"box_art_url"`
}

func categories(raw []helixGame) []Category {
	out := make([]Category, 0, len(raw))
	for _, x := range raw {
		art := strings.NewReplacer("52x72", "104x144", "{width}x{height}", "104x144").Replace(x.BoxArt)
		out = append(out, Category{ID: x.ID, Name: x.Name, BoxArt: art})
	}
	return out
}

const (
	topPages = 5 // 100 catégories par page
	topKeep  = 6 * time.Hour
)

// topCategories donne les 500 catégories les plus regardées, pour que la page reconnaisse un jeu
// dans un titre (« live warthunder ») sans envoyer le titre. Gardées 6 h en mémoire.
func (m *Module) topCategories(ctx context.Context) ([]Category, error) {
	m.mu.Lock()
	c, list, at := m.client, m.top, m.topAt
	m.mu.Unlock()
	if c == nil {
		return []Category{}, nil
	}
	if len(list) > 0 && time.Since(at) < topKeep {
		return list, nil
	}
	list = []Category{}
	after := ""
	for range topPages {
		q := url.Values{"first": {"100"}}
		if after != "" {
			q.Set("after", after)
		}
		var raw []helixGame
		next, _, err := c.getPage(ctx, "/games/top", q, &raw)
		if err != nil {
			if len(list) == 0 {
				return nil, err
			}
			break // le début de la liste suffit
		}
		list = append(list, categories(raw)...)
		if after = next; next == "" {
			break
		}
	}
	if len(list) > 0 {
		m.mu.Lock()
		m.top, m.topAt = list, time.Now()
		m.mu.Unlock()
	}
	return list, nil
}
