package twitch

// Connexion avec ton compte Twitch (« Se connecter avec Twitch »).
// Le jeton d'application suffit pour lire ; pour CHANGER le titre et la catégorie
// du live, Twitch exige ton accord : c'est le flux OAuth « authorization code ».
//
//  1. la page demande une adresse de connexion (POST /api/twitch/auth/start) ;
//  2. tu acceptes sur twitch.tv, qui te renvoie sur l'agent (GET /api/twitch/auth/callback)
//     avec un code et le « state » tiré au hasard à l'étape 1 (anti-usurpation) ;
//  3. l'agent échange le code contre un jeton, gardé dans twitch.json (lisible par toi seul)
//     et renouvelé tout seul. Il n'est jamais renvoyé à la page.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Droits demandés : modifier le titre et la catégorie de la chaîne.
const userScopes = "channel:manage:broadcast"

// UserAuth : ton compte Twitch connecté (dans twitch.json).
type UserAuth struct {
	AccessToken  string    `json:"accessToken"`
	RefreshToken string    `json:"refreshToken"`
	Expires      time.Time `json:"expires"`
	UserID       string    `json:"userId"`
	Login        string    `json:"login"`
	RedirectURI  string    `json:"redirectUri"`
}

// Account : ce que la page voit du compte connecté.
type Account struct {
	Login string `json:"login"`
}

type pendingAuth struct {
	redirect string
	expires  time.Time
}

// RedirectURI : adresse de retour à déclarer dans l'appli Twitch (dev.twitch.tv).
// Twitch n'accepte http:// que pour « localhost » : 127.0.0.1 est réécrit.
func RedirectURI(r *http.Request) string {
	scheme := "http"
	if r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	host := r.Host
	if h, port, err := net.SplitHostPort(host); err == nil && (h == "127.0.0.1" || h == "::1") {
		host = "localhost:" + port
	}
	return scheme + "://" + host + "/api/twitch/auth/callback"
}

func randomState() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// tokenRequest appelle id.twitch.tv/oauth2/token (code ou renouvellement).
func (c *Client) tokenRequest(ctx context.Context, form url.Values) (UserAuth, error) {
	form.Set("client_id", c.ClientID)
	form.Set("client_secret", c.ClientSecret)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, c.AuthURL, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return UserAuth{}, errors.New("Twitch injoignable (connexion Internet ?)")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return UserAuth{}, fmt.Errorf("Twitch a refusé la connexion (%d)", res.StatusCode)
	}
	var body struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int    `json:"expires_in"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil || body.AccessToken == "" {
		return UserAuth{}, errors.New("réponse de jeton Twitch illisible")
	}
	return UserAuth{AccessToken: body.AccessToken, RefreshToken: body.RefreshToken,
		Expires: time.Now().Add(time.Duration(body.ExpiresIn)*time.Second - time.Minute)}, nil
}

// userDo envoie une requête Helix avec le jeton de ton compte.
func (c *Client) userDo(ctx context.Context, token, method, path string, q url.Values, body any) (*http.Response, error) {
	var rd *strings.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = strings.NewReader(string(b))
	} else {
		rd = strings.NewReader("")
	}
	req, _ := http.NewRequestWithContext(ctx, method, c.APIURL+path+"?"+q.Encode(), rd)
	req.Header.Set("Client-Id", c.ClientID)
	req.Header.Set("Authorization", "Bearer "+token)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, errors.New("Twitch injoignable (connexion Internet ?)")
	}
	return res, nil
}

var errNotConnected = errors.New("connecte d'abord ton compte Twitch (bouton « Se connecter avec Twitch »)")

// userToken renvoie un jeton valable, renouvelé si besoin (et enregistré).
func (m *Module) userToken(ctx context.Context) (string, *Client, string, error) {
	m.mu.Lock()
	c, ua := m.client, m.s.User
	m.mu.Unlock()
	if c == nil || ua == nil || ua.AccessToken == "" {
		return "", nil, "", errNotConnected
	}
	if time.Now().Before(ua.Expires) {
		return ua.AccessToken, c, ua.UserID, nil
	}
	fresh, err := c.tokenRequest(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {ua.RefreshToken}})
	if err != nil {
		return "", nil, "", errors.New("connexion Twitch expirée : reconnecte ton compte")
	}
	fresh.UserID, fresh.Login, fresh.RedirectURI = ua.UserID, ua.Login, ua.RedirectURI
	m.mu.Lock()
	m.s.User = &fresh
	err = m.saveLocked()
	m.mu.Unlock()
	return fresh.AccessToken, c, fresh.UserID, err
}

func (m *Module) saveLocked() error {
	b, _ := json.MarshalIndent(m.s, "", "  ")
	_ = os.MkdirAll(filepath.Dir(m.path), 0o700)
	return safefile.Write(m.path, b, 0o600)
}

// Category : une catégorie (jeu) Twitch, pour choisir celle du live.
type Category struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	BoxArt string `json:"boxArtUrl"`
}

// SetChannel change le titre et/ou la catégorie de ta chaîne.
func (m *Module) SetChannel(ctx context.Context, title, gameID string) error {
	tok, c, uid, err := m.userToken(ctx)
	if err != nil {
		return err
	}
	body := map[string]string{}
	if title = strings.TrimSpace(title); title != "" {
		if len([]rune(title)) > 140 {
			return errors.New("titre trop long (140 caractères au plus)")
		}
		body["title"] = title
	}
	if gameID != "" {
		body["game_id"] = gameID
	}
	if len(body) == 0 {
		return errors.New("rien à changer")
	}
	res, err := c.userDo(ctx, tok, http.MethodPatch, "/channels", url.Values{"broadcaster_id": {uid}}, body)
	if err != nil {
		return err
	}
	res.Body.Close()
	switch res.StatusCode {
	case 204, 200:
		select { // relire la chaîne tout de suite
		case m.wake <- struct{}{}:
		default:
		}
		return nil
	case 401:
		return errors.New("Twitch refuse : reconnecte ton compte")
	}
	return fmt.Errorf("Twitch a répondu %d", res.StatusCode)
}

func (m *Module) authRoutes(add func(string, http.HandlerFunc)) {
	// Étape 1 : adresse de connexion à ouvrir.
	add("POST /api/twitch/auth/start", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		c := m.client
		m.mu.Unlock()
		if c == nil {
			httpx.Error(w, http.StatusConflict, "règle d'abord l'identifiant client et le secret de ton appli Twitch")
			return
		}
		redirect := RedirectURI(r)
		state := randomState()
		m.mu.Lock()
		if m.pending == nil {
			m.pending = map[string]pendingAuth{}
		}
		for k, p := range m.pending { // ménage des demandes abandonnées
			if time.Now().After(p.expires) {
				delete(m.pending, k)
			}
		}
		m.pending[state] = pendingAuth{redirect: redirect, expires: time.Now().Add(10 * time.Minute)}
		m.mu.Unlock()
		q := url.Values{"client_id": {c.ClientID}, "redirect_uri": {redirect}, "response_type": {"code"},
			"scope": {userScopes}, "state": {state}, "force_verify": {"true"}}
		httpx.JSON(w, map[string]string{"url": "https://id.twitch.tv/oauth2/authorize?" + q.Encode(), "redirectUri": redirect})
	})
	add("DELETE /api/twitch/auth", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		ua, c := m.s.User, m.client
		m.s.User = nil
		err := m.saveLocked()
		m.mu.Unlock()
		if ua != nil && c != nil { // on prévient Twitch que le jeton ne sert plus
			form := url.Values{"client_id": {c.ClientID}, "token": {ua.AccessToken}}
			if req, e := http.NewRequestWithContext(r.Context(), http.MethodPost, "https://id.twitch.tv/oauth2/revoke", strings.NewReader(form.Encode())); e == nil {
				req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
				if res, e := c.HTTP.Do(req); e == nil {
					res.Body.Close()
				}
			}
		}
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("GET /api/twitch/categories", func(w http.ResponseWriter, r *http.Request) {
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		m.mu.Lock()
		c := m.client
		m.mu.Unlock()
		if c == nil || q == "" {
			httpx.JSON(w, []Category{})
			return
		}
		var raw []helixGame
		if _, err := c.get(r.Context(), "/search/categories", url.Values{"query": {q}, "first": {"8"}}, &raw); err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, categories(raw))
	})
	add("GET /api/twitch/categories/top", func(w http.ResponseWriter, r *http.Request) {
		list, err := m.topCategories(r.Context())
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, list)
	})
	add("PUT /api/twitch/channel", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Title  string `json:"title"`
			GameID string `json:"gameId"`
		}
		if !httpx.Decode(w, r, 2048, &in) {
			return
		}
		if err := m.SetChannel(r.Context(), in.Title, in.GameID); err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

// PublicRoutes : le retour de Twitch arrive sans le jeton de l'agent (c'est une
// simple navigation). Il est protégé par le « state » à usage unique.
func (m *Module) PublicRoutes(add func(string, http.HandlerFunc)) {
	m.overlayRoutes(add)
	add("GET /api/twitch/auth/callback", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		state := q.Get("state")
		m.mu.Lock()
		p, ok := m.pending[state]
		delete(m.pending, state)
		c := m.client
		m.mu.Unlock()
		done := func(msg string) {
			m.mu.Lock()
			m.authErr = msg
			m.mu.Unlock()
			http.Redirect(w, r, "/#/stream", http.StatusFound)
		}
		switch {
		case state == "" || !ok || time.Now().After(p.expires):
			done("demande de connexion inconnue ou expirée : recommence")
			return
		case q.Get("error") != "":
			done("connexion annulée sur Twitch")
			return
		case c == nil:
			done("appli Twitch non réglée")
			return
		}
		ua, err := c.tokenRequest(r.Context(), url.Values{"grant_type": {"authorization_code"}, "code": {q.Get("code")}, "redirect_uri": {p.redirect}})
		if err != nil {
			done(err.Error())
			return
		}
		res, err := c.userDo(r.Context(), ua.AccessToken, http.MethodGet, "/users", url.Values{}, nil)
		if err != nil {
			done(err.Error())
			return
		}
		var users struct {
			Data []helixUser `json:"data"`
		}
		err = json.NewDecoder(res.Body).Decode(&users)
		res.Body.Close()
		if err != nil || len(users.Data) == 0 {
			done("compte Twitch illisible")
			return
		}
		ua.UserID, ua.Login, ua.RedirectURI = users.Data[0].ID, users.Data[0].Login, p.redirect
		m.mu.Lock()
		m.s.User = &ua
		if m.s.Channel == "" {
			m.s.Channel = ua.Login
		}
		channel := m.s.Channel
		err = m.saveLocked()
		m.mu.Unlock()
		m.chat.setChannel(channel)
		if err != nil {
			done("impossible d'enregistrer la connexion")
			return
		}
		done("")
	})
}

// ── Pour le Mode Live (internal/live) ──

// LiveNow : le live en cours vu par Twitch, ou nil.
func (m *Module) LiveNow() *Live {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.remote.Live == nil {
		return nil
	}
	l := *m.remote.Live
	return &l
}

// ChannelInfo : nom de la chaîne, titre et catégorie actuels, compte connecté.
func (m *Module) ChannelInfo() (channel, title, game string, connected bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.remote.Info != nil {
		title, game = m.remote.Info.Title, m.remote.Info.GameName
	}
	return m.s.Channel, title, game, m.s.User != nil
}

// Wake relit Twitch tout de suite (au début d'un live, pour le voir passer en direct).
func (m *Module) Wake() {
	select {
	case m.wake <- struct{}{}:
	default:
	}
}
