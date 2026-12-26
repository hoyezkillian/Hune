// Package twitch : module « HUNE Studio ». Il lit la chaîne Twitch (profil, live en
// cours, rediffusions, clips, planning public) avec l'API officielle « Helix », garde
// l'historique des lives vus par l'agent, et range ton planning et tes idées de streams.
//
// Pour parler à l'API, Twitch demande une « application » gratuite créée sur
// https://dev.twitch.tv/console (identifiant client + secret). Le secret vaut un mot de
// passe : il reste dans twitch.json sur ta machine et l'API de l'agent ne le renvoie jamais.
package twitch

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// Client parle à l'API Helix avec un « jeton d'application » (client credentials) :
// pas besoin de te connecter avec ton compte, on ne lit que des données publiques.
type Client struct {
	ClientID, ClientSecret string
	AuthURL, APIURL        string // remplaçables dans les tests
	HTTP                   *http.Client

	mu      sync.Mutex
	token   string
	expires time.Time
}

func NewClient(id, secret string) *Client {
	return &Client{
		ClientID: id, ClientSecret: secret,
		AuthURL: "https://id.twitch.tv/oauth2/token", APIURL: "https://api.twitch.tv/helix",
		HTTP: &http.Client{Timeout: 15 * time.Second},
	}
}

var ErrBadCredentials = errors.New("identifiants Twitch refusés : vérifie l'identifiant client et le secret")

func (c *Client) appToken(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.token != "" && time.Now().Before(c.expires) {
		return c.token, nil
	}
	form := url.Values{"client_id": {c.ClientID}, "client_secret": {c.ClientSecret}, "grant_type": {"client_credentials"}}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, c.AuthURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", errors.New("Twitch injoignable (connexion Internet ?)")
	}
	defer res.Body.Close()
	if res.StatusCode == 400 || res.StatusCode == 401 || res.StatusCode == 403 {
		return "", ErrBadCredentials
	}
	if res.StatusCode != 200 {
		return "", fmt.Errorf("Twitch a répondu %d à la demande de jeton", res.StatusCode)
	}
	var body struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil || body.AccessToken == "" {
		return "", errors.New("réponse de jeton Twitch illisible")
	}
	c.token = body.AccessToken
	c.expires = time.Now().Add(time.Duration(body.ExpiresIn)*time.Second - time.Minute)
	return c.token, nil
}

// get appelle GET {APIURL}/{path}?{q} et décode le champ "data" dans out.
// Renvoie (false, nil) si Twitch répond 404 (ex. aucun planning publié).
func (c *Client) get(ctx context.Context, path string, q url.Values, out any) (bool, error) {
	_, ok, err := c.getPage(ctx, path, q, out)
	return ok, err
}

// getPage donne aussi la marque de la page suivante (vide à la dernière).
func (c *Client) getPage(ctx context.Context, path string, q url.Values, out any) (string, bool, error) {
	for attempt := 0; attempt < 2; attempt++ {
		tok, err := c.appToken(ctx)
		if err != nil {
			return "", false, err
		}
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet, c.APIURL+path+"?"+q.Encode(), nil)
		req.Header.Set("Client-Id", c.ClientID)
		req.Header.Set("Authorization", "Bearer "+tok)
		res, err := c.HTTP.Do(req)
		if err != nil {
			return "", false, errors.New("Twitch injoignable (connexion Internet ?)")
		}
		switch {
		case res.StatusCode == 401 && attempt == 0: // jeton expiré : on en redemande un
			res.Body.Close()
			c.mu.Lock()
			c.token = ""
			c.mu.Unlock()
			continue
		case res.StatusCode == 404:
			res.Body.Close()
			return "", false, nil
		case res.StatusCode != 200:
			res.Body.Close()
			return "", false, fmt.Errorf("Twitch a répondu %d sur %s", res.StatusCode, path)
		}
		var env struct {
			Data       json.RawMessage `json:"data"`
			Pagination struct {
				Cursor string `json:"cursor"`
			} `json:"pagination"`
		}
		err = json.NewDecoder(res.Body).Decode(&env)
		res.Body.Close()
		if err != nil {
			return "", false, err
		}
		return env.Pagination.Cursor, true, json.Unmarshal(env.Data, out)
	}
	return "", false, ErrBadCredentials
}

// ── Formes renvoyées par Helix (seulement les champs utiles) ──

type helixUser struct {
	ID              string    `json:"id"`
	Login           string    `json:"login"`
	DisplayName     string    `json:"display_name"`
	Description     string    `json:"description"`
	ProfileImageURL string    `json:"profile_image_url"`
	BroadcasterType string    `json:"broadcaster_type"`
	CreatedAt       time.Time `json:"created_at"`
}

type helixStream struct {
	ID           string    `json:"id"`
	GameName     string    `json:"game_name"`
	Title        string    `json:"title"`
	ViewerCount  int       `json:"viewer_count"`
	StartedAt    time.Time `json:"started_at"`
	ThumbnailURL string    `json:"thumbnail_url"`
}

type helixChannel struct {
	GameName string   `json:"game_name"`
	Title    string   `json:"title"`
	Tags     []string `json:"tags"`
}

type helixVideo struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	URL          string    `json:"url"`
	ThumbnailURL string    `json:"thumbnail_url"`
	ViewCount    int       `json:"view_count"`
	Duration     string    `json:"duration"` // "3h21m5s"
	CreatedAt    time.Time `json:"created_at"`
}

type helixClip struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	URL          string    `json:"url"`
	ThumbnailURL string    `json:"thumbnail_url"`
	ViewCount    int       `json:"view_count"`
	CreatorName  string    `json:"creator_name"`
	Duration     float64   `json:"duration"`
	CreatedAt    time.Time `json:"created_at"`
}

type helixSchedule struct {
	Segments []struct {
		ID         string     `json:"id"`
		StartTime  time.Time  `json:"start_time"`
		EndTime    *time.Time `json:"end_time"`
		Title      string     `json:"title"`
		CanceledAt *time.Time `json:"canceled_until"`
		Category   *struct {
			Name string `json:"name"`
		} `json:"category"`
	} `json:"segments"`
}

// ParseDuration lit les durées Twitch ("3h21m5s", "45m", "12s") en secondes.
func ParseDuration(s string) int {
	total, n := 0, 0
	for _, r := range s {
		switch {
		case r >= '0' && r <= '9':
			n = n*10 + int(r-'0')
		case r == 'h':
			total, n = total+n*3600, 0
		case r == 'm':
			total, n = total+n*60, 0
		case r == 's':
			total, n = total+n, 0
		}
	}
	return total
}

// thumb remplace les gabarits de taille des miniatures Twitch.
func thumb(u string) string {
	r := strings.NewReplacer("%{width}", "320", "%{height}", "180", "{width}", "320", "{height}", "180")
	return r.Replace(u)
}
