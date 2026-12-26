package editor

// Envoi des vidéos fabriquées sur YouTube et TikTok.
//
// Chaque plateforme exige sa propre « appli » (un identifiant et un secret), créée par
// l'utilisateur sur sa console développeur (Google Cloud, TikTok for Developers) : Hune
// n'a pas d'appli commune, rien ne passe par un serveur de Hune. Ensuite :
//  1. la page demande une adresse de connexion (POST /api/editor/publish/{p}/connect) ;
//  2. l'utilisateur accepte chez Google ou TikTok, qui le renvoie sur l'agent
//     (GET /api/editor/{p}/callback) avec un code et le « state » tiré au hasard ;
//  3. l'agent échange le code (avec la preuve PKCE) contre un jeton, gardé dans
//     publish.json (lisible par l'utilisateur seul), jamais renvoyé à la page.
//
// YouTube : envoi « reprenable » de l'API YouTube Data v3. Tant que l'appli Google n'est pas
// validée par Google, YouTube garde les vidéos envoyées en privé.
// TikTok : la vidéo arrive dans les brouillons de l'appli TikTok (droit video.upload) ;
// on la termine dans l'appli (son, description), comme TikTok le demande.

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Endpoints : adresses des plateformes (remplacées dans les tests).
type Endpoints struct {
	Auth, Token, Account, Upload string
}

var platformURLs = map[string]Endpoints{
	"youtube": {
		Auth:    "https://accounts.google.com/o/oauth2/v2/auth",
		Token:   "https://oauth2.googleapis.com/token",
		Account: "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
		Upload:  "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
	},
	"tiktok": {
		Auth:    "https://www.tiktok.com/v2/auth/authorize/",
		Token:   "https://open.tiktokapis.com/v2/oauth/token/",
		Account: "https://open.tiktokapis.com/v2/user/info/?fields=display_name",
		Upload:  "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/",
	},
}

var platformScopes = map[string]string{
	"youtube": "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
	"tiktok":  "user.info.basic,video.upload",
}

// Platform : l'appli et le compte connectés pour une plateforme (dans publish.json).
type Platform struct {
	ClientID     string    `json:"clientId"`
	ClientSecret string    `json:"clientSecret"`
	AccessToken  string    `json:"accessToken"`
	RefreshToken string    `json:"refreshToken"`
	Expires      time.Time `json:"expires"`
	Account      string    `json:"account"`
	Redirect     string    `json:"redirect"`
}

// PlatformStatus : ce que la page voit (jamais de secret ni de jeton).
type PlatformStatus struct {
	ClientID    string `json:"clientId"`
	HasSecret   bool   `json:"hasSecret"`
	Connected   bool   `json:"connected"`
	Account     string `json:"account"`
	RedirectURI string `json:"redirectUri"` // adresse de retour à déclarer dans l'appli
}

type pendingLogin struct {
	platform, verifier, redirect string
	expires                      time.Time
}

// Publisher : les comptes connectés et les connexions en attente.
type Publisher struct {
	path string
	urls map[string]Endpoints
	http *http.Client

	mu      sync.Mutex
	p       map[string]*Platform
	pending map[string]pendingLogin
}

func newPublisher(path string) *Publisher {
	pb := &Publisher{path: path, urls: platformURLs, http: &http.Client{Timeout: 30 * time.Second}, p: map[string]*Platform{}, pending: map[string]pendingLogin{}}
	if b, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(b, &pb.p)
	}
	if pb.p == nil { // fichier qui ne contient que « null »
		pb.p = map[string]*Platform{}
	}
	for _, name := range []string{"youtube", "tiktok"} {
		if pb.p[name] == nil {
			pb.p[name] = &Platform{}
		}
	}
	return pb
}

func (pb *Publisher) saveLocked() error {
	b, _ := json.MarshalIndent(pb.p, "", "  ")
	return safefile.Write(pb.path, b, 0o600)
}

// redirectURI : l'adresse de retour. Google veut 127.0.0.1, TikTok « localhost » ;
// toutes deux pointent vers l'agent, sur ce PC.
func redirectURI(r *http.Request, platform string) string {
	_, port, err := net.SplitHostPort(r.Host)
	if err != nil {
		port = "8484"
	}
	if platform == "youtube" {
		return "http://127.0.0.1:" + port + "/api/editor/youtube/callback"
	}
	return "http://localhost:" + port + "/api/editor/tiktok/callback/"
}

func (pb *Publisher) status(r *http.Request) map[string]PlatformStatus {
	pb.mu.Lock()
	defer pb.mu.Unlock()
	out := map[string]PlatformStatus{}
	for name, p := range pb.p {
		out[name] = PlatformStatus{ClientID: p.ClientID, HasSecret: p.ClientSecret != "", Connected: p.RefreshToken != "" || p.AccessToken != "", Account: p.Account, RedirectURI: redirectURI(r, name)}
	}
	return out
}

func verifier() string { return newID() + newID() + newID()[:8] } // 72 caractères hexadécimaux

// loginURL prépare la connexion : state au hasard, preuve PKCE, adresse de retour.
func (pb *Publisher) loginURL(platform, redirect string) (string, error) {
	pb.mu.Lock()
	defer pb.mu.Unlock()
	p := pb.p[platform]
	if p == nil || p.ClientID == "" || p.ClientSecret == "" {
		return "", errors.New("renseigne d'abord l'identifiant et le secret de ton appli")
	}
	now := time.Now()
	for k, v := range pb.pending {
		if now.After(v.expires) {
			delete(pb.pending, k)
		}
	}
	state, ver := newID(), verifier()
	pb.pending[state] = pendingLogin{platform: platform, verifier: ver, redirect: redirect, expires: now.Add(10 * time.Minute)}
	sum := sha256.Sum256([]byte(ver))
	q := url.Values{"redirect_uri": {redirect}, "response_type": {"code"}, "state": {state}, "code_challenge_method": {"S256"}}
	if platform == "youtube" {
		q.Set("client_id", p.ClientID)
		q.Set("scope", platformScopes[platform])
		q.Set("access_type", "offline")
		q.Set("prompt", "consent")
		q.Set("code_challenge", base64.RawURLEncoding.EncodeToString(sum[:]))
	} else {
		q.Set("client_key", p.ClientID)
		q.Set("scope", platformScopes[platform])
		q.Set("code_challenge", hex.EncodeToString(sum[:])) // TikTok veut l'empreinte en hexadécimal
	}
	return pb.urls[platform].Auth + "?" + q.Encode(), nil
}

type tokenReply struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	Error        string `json:"error"`
	ErrorDesc    string `json:"error_description"`
}

func (pb *Publisher) token(ctx context.Context, platform string, p Platform, form url.Values) (tokenReply, error) {
	if platform == "youtube" {
		form.Set("client_id", p.ClientID)
	} else {
		form.Set("client_key", p.ClientID)
	}
	form.Set("client_secret", p.ClientSecret)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, pb.urls[platform].Token, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := pb.http.Do(req)
	if err != nil {
		return tokenReply{}, err
	}
	defer res.Body.Close()
	var t tokenReply
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&t)
	if t.AccessToken == "" {
		msg := t.ErrorDesc
		if msg == "" {
			msg = t.Error
		}
		if msg == "" {
			msg = res.Status
		}
		return t, errors.New("connexion refusée : " + msg)
	}
	return t, nil
}

// finish échange le code reçu au retour contre les jetons.
func (pb *Publisher) finish(ctx context.Context, platform, state, code string) error {
	pb.mu.Lock()
	pl, ok := pb.pending[state]
	delete(pb.pending, state) // usage unique
	p := *pb.p[platform]
	pb.mu.Unlock()
	if !ok || pl.platform != platform || time.Now().After(pl.expires) || code == "" {
		return errors.New("lien de connexion expiré : recommence depuis Hune")
	}
	t, err := pb.token(ctx, platform, p, url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {pl.redirect}, "code_verifier": {pl.verifier}})
	if err != nil {
		return err
	}
	p.AccessToken, p.RefreshToken, p.Expires, p.Redirect = t.AccessToken, t.RefreshToken, time.Now().Add(time.Duration(t.ExpiresIn)*time.Second), pl.redirect
	p.Account = pb.accountName(ctx, platform, p.AccessToken)
	pb.mu.Lock()
	defer pb.mu.Unlock()
	*pb.p[platform] = p
	return pb.saveLocked()
}

// accountName : le nom de la chaîne YouTube ou du compte TikTok, pour l'afficher.
func (pb *Publisher) accountName(ctx context.Context, platform, access string) string {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, pb.urls[platform].Account, nil)
	req.Header.Set("Authorization", "Bearer "+access)
	res, err := pb.http.Do(req)
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	var v struct {
		Items []struct {
			Snippet struct {
				Title string `json:"title"`
			} `json:"snippet"`
		} `json:"items"`
		Data struct {
			User struct {
				DisplayName string `json:"display_name"`
			} `json:"user"`
		} `json:"data"`
	}
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v)
	if len(v.Items) > 0 {
		return v.Items[0].Snippet.Title
	}
	return v.Data.User.DisplayName
}

// access renvoie un jeton valable, renouvelé si besoin.
func (pb *Publisher) access(ctx context.Context, platform string) (string, error) {
	pb.mu.Lock()
	p := *pb.p[platform]
	pb.mu.Unlock()
	if p.AccessToken == "" {
		return "", errors.New("connecte d'abord ton compte")
	}
	if time.Until(p.Expires) > 2*time.Minute {
		return p.AccessToken, nil
	}
	if p.RefreshToken == "" {
		return "", errors.New("connexion expirée : reconnecte ton compte")
	}
	t, err := pb.token(ctx, platform, p, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {p.RefreshToken}})
	if err != nil {
		return "", err
	}
	pb.mu.Lock()
	defer pb.mu.Unlock()
	cur := pb.p[platform]
	cur.AccessToken, cur.Expires = t.AccessToken, time.Now().Add(time.Duration(t.ExpiresIn)*time.Second)
	if t.RefreshToken != "" {
		cur.RefreshToken = t.RefreshToken
	}
	return cur.AccessToken, pb.saveLocked()
}

// UploadInput : ce que la page envoie pour publier une vidéo fabriquée.
type UploadInput struct {
	ID          string   `json:"id"` // "out/…"
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
	Privacy     string   `json:"privacy"` // YouTube : "private", "unlisted", "public"
}

// countingReader annonce l'avancement de l'envoi.
type countingReader struct {
	r    io.Reader
	n    int64
	tick func(int64)
}

func (c *countingReader) Read(b []byte) (int, error) {
	n, err := c.r.Read(b)
	c.n += int64(n)
	c.tick(c.n)
	return n, err
}

// youtubeUpload : envoi reprenable en deux temps (annonce de la vidéo, puis le fichier).
func (pb *Publisher) youtubeUpload(ctx context.Context, token, file string, in UploadInput, progress func(float64)) (string, error) {
	f, err := os.Open(file)
	if err != nil {
		return "", err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return "", err
	}
	meta := map[string]any{
		"snippet": map[string]any{"title": in.Title, "description": in.Description, "tags": in.Tags, "categoryId": "20"}, // 20 = jeux vidéo
		"status":  map[string]any{"privacyStatus": in.Privacy, "selfDeclaredMadeForKids": false},
	}
	body, _ := json.Marshal(meta)
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, pb.urls["youtube"].Upload, bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json; charset=UTF-8")
	req.Header.Set("X-Upload-Content-Type", "video/mp4")
	req.Header.Set("X-Upload-Content-Length", strconv.FormatInt(st.Size(), 10))
	res, err := pb.http.Do(req)
	if err != nil {
		return "", err
	}
	res.Body.Close()
	loc := res.Header.Get("Location")
	if res.StatusCode != http.StatusOK || loc == "" {
		return "", fmt.Errorf("YouTube refuse l'envoi (%s) : vérifie que l'API YouTube Data v3 est activée dans ton projet Google", res.Status)
	}
	put, _ := http.NewRequestWithContext(ctx, http.MethodPut, loc, &countingReader{r: f, tick: func(n int64) { progress(float64(n) / float64(st.Size())) }})
	put.ContentLength = st.Size()
	put.Header.Set("Authorization", "Bearer "+token)
	put.Header.Set("Content-Type", "video/mp4")
	upload := &http.Client{} // pas de limite de temps : une grosse vidéo peut prendre longtemps
	res, err = upload.Do(put)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var v struct {
		ID    string `json:"id"`
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v)
	if v.ID == "" {
		return "", fmt.Errorf("YouTube : %s %s", res.Status, v.Error.Message)
	}
	return "https://youtu.be/" + v.ID, nil
}

// tiktokChunks : TikTok veut des morceaux de 5 à 64 Mo ; le reste va dans le dernier.
func tiktokChunks(size int64) (chunk int64, count int64) {
	const max = 64 << 20
	if size <= max {
		return size, 1
	}
	chunk = 32 << 20
	return chunk, size / chunk
}

// tiktokUpload : la vidéo part dans les brouillons de l'appli TikTok.
func (pb *Publisher) tiktokUpload(ctx context.Context, token, file string, progress func(float64)) error {
	f, err := os.Open(file)
	if err != nil {
		return err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return err
	}
	size := st.Size()
	chunk, count := tiktokChunks(size)
	body, _ := json.Marshal(map[string]any{"source_info": map[string]any{"source": "FILE_UPLOAD", "video_size": size, "chunk_size": chunk, "total_chunk_count": count}})
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, pb.urls["tiktok"].Upload, bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json; charset=UTF-8")
	res, err := pb.http.Do(req)
	if err != nil {
		return err
	}
	var v struct {
		Data struct {
			UploadURL string `json:"upload_url"`
		} `json:"data"`
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v)
	res.Body.Close()
	if v.Data.UploadURL == "" {
		return fmt.Errorf("TikTok refuse l'envoi : %s %s", v.Error.Code, v.Error.Message)
	}
	upload := &http.Client{}
	for i := range count {
		from := i * chunk
		to := from + chunk - 1
		if i == count-1 {
			to = size - 1
		}
		put, _ := http.NewRequestWithContext(ctx, http.MethodPut, v.Data.UploadURL,
			&countingReader{r: io.NewSectionReader(f, from, to-from+1), tick: func(n int64) { progress(float64(from+n) / float64(size)) }})
		put.ContentLength = to - from + 1
		put.Header.Set("Content-Type", "video/mp4")
		put.Header.Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", from, to, size))
		res, err := upload.Do(put)
		if err != nil {
			return err
		}
		res.Body.Close()
		if res.StatusCode != http.StatusPartialContent && res.StatusCode != http.StatusCreated && res.StatusCode != http.StatusOK {
			return fmt.Errorf("TikTok : envoi du morceau %d refusé (%s)", i+1, res.Status)
		}
	}
	return nil
}

// upload lance l'envoi en tâche de fond.
// UploadResult : comment s'est fini un envoi.
type UploadResult struct {
	Platform string // "YouTube" ou "TikTok"
	Name     string // nom de la vidéo
	Link     string // YouTube seulement
	OK       bool
}

func (m *Module) upload(platform string, in UploadInput) (*Job, error) {
	if platform != "youtube" && platform != "tiktok" {
		return nil, errors.New("plateforme inconnue")
	}
	file, err := m.resolve(in.ID)
	if err != nil || !strings.HasPrefix(in.ID, "out/") {
		return nil, errors.New("vidéo introuvable")
	}
	in.Title = strings.TrimSpace(in.Title)
	if platform == "youtube" {
		if in.Title == "" || len([]rune(in.Title)) > 100 || strings.ContainsAny(in.Title, "<>") {
			return nil, errors.New("titre : 1 à 100 caractères, sans < ni >")
		}
		if len([]rune(in.Description)) > 5000 || strings.ContainsAny(in.Description, "<>") {
			return nil, errors.New("description : 5000 caractères au plus, sans < ni >")
		}
		if in.Privacy != "private" && in.Privacy != "unlisted" && in.Privacy != "public" {
			return nil, errors.New("visibilité inconnue")
		}
		if len(in.Tags) > 30 {
			in.Tags = in.Tags[:30]
		}
	}
	label := map[string]string{"youtube": "YouTube", "tiktok": "TikTok"}[platform]
	name := strings.TrimSuffix(strings.TrimPrefix(in.ID, "out/"), ".mp4")
	send := func(ctx context.Context, j *Job) error {
		token, err := m.pub.access(ctx, platform)
		if err != nil {
			return err
		}
		m.update(j, "envoi sur "+label+"…", 0)
		progress := func(p float64) { m.update(j, "", min(p, 0.99)) }
		if platform == "youtube" {
			link, err := m.pub.youtubeUpload(ctx, token, file, in, progress)
			if err != nil {
				return err
			}
			m.mu.Lock()
			j.Link = link
			m.mu.Unlock()
			return nil
		}
		return m.pub.tiktokUpload(ctx, token, file, progress)
	}
	return m.startJob("upload", label+" · "+name, platform+":"+in.ID, func(ctx context.Context, j *Job) error {
		err := send(ctx, j)
		if m.OnUpload != nil && ctx.Err() == nil {
			m.mu.Lock()
			link := j.Link
			m.mu.Unlock()
			m.OnUpload(UploadResult{Platform: label, Name: name, Link: link, OK: err == nil})
		}
		return err
	}), nil
}

func (m *Module) publishRoutes(add func(string, http.HandlerFunc)) {
	add("GET /api/editor/publish", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.pub.status(r))
	})
	add("PUT /api/editor/publish/{platform}/app", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ClientID     string `json:"clientId"`
			ClientSecret string `json:"clientSecret"` // vide = garder l'ancien
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		pb := m.pub
		pb.mu.Lock()
		defer pb.mu.Unlock()
		p := pb.p[r.PathValue("platform")]
		if p == nil {
			httpx.Error(w, http.StatusNotFound, "plateforme inconnue")
			return
		}
		id, secret := strings.TrimSpace(in.ClientID), strings.TrimSpace(in.ClientSecret)
		if id == "" || len(id) > 200 || len(secret) > 200 {
			httpx.Error(w, http.StatusBadRequest, "identifiant manquant")
			return
		}
		if id != p.ClientID { // autre appli : on oublie l'ancien compte
			*p = Platform{}
		}
		p.ClientID = id
		if secret != "" {
			p.ClientSecret = secret
		}
		if err := pb.saveLocked(); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/editor/publish/{platform}/connect", func(w http.ResponseWriter, r *http.Request) {
		platform := r.PathValue("platform")
		if _, ok := platformURLs[platform]; !ok {
			httpx.Error(w, http.StatusNotFound, "plateforme inconnue")
			return
		}
		u, err := m.pub.loginURL(platform, redirectURI(r, platform))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, map[string]string{"url": u})
	})
	add("POST /api/editor/publish/{platform}/disconnect", func(w http.ResponseWriter, r *http.Request) {
		pb := m.pub
		pb.mu.Lock()
		defer pb.mu.Unlock()
		p := pb.p[r.PathValue("platform")]
		if p == nil {
			httpx.Error(w, http.StatusNotFound, "plateforme inconnue")
			return
		}
		p.AccessToken, p.RefreshToken, p.Account, p.Expires = "", "", "", time.Time{}
		_ = pb.saveLocked()
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/editor/publish/{platform}/upload", func(w http.ResponseWriter, r *http.Request) {
		var in UploadInput
		if !httpx.Decode(w, r, 64<<10, &in) {
			return
		}
		j, err := m.upload(r.PathValue("platform"), in)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, m.snapshot(j))
	})
}

// callbackPage : la petite page affichée au retour de Google ou TikTok.
func callbackPage(w http.ResponseWriter, ok bool, msg string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	title := "Compte connecté"
	if !ok {
		title = "Connexion impossible"
		w.WriteHeader(http.StatusBadRequest)
	}
	fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><title>Hune</title><body style="font:16px system-ui;background:#0b0b0a;color:#ecebe4;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h1 style="font-size:22px">%s</h1><p>%s</p><p>%s</p></div>`,
		html.EscapeString(i18n.T(title)), html.EscapeString(i18n.T(msg)), i18n.T("Tu peux fermer cet onglet et revenir dans Hune."))
}

func (m *Module) publishCallbacks(add func(string, http.HandlerFunc)) {
	for _, platform := range []string{"youtube", "tiktok"} {
		pattern := "GET /api/editor/" + platform + "/callback"
		if platform == "tiktok" {
			pattern += "/"
		}
		add(pattern, func(w http.ResponseWriter, r *http.Request) {
			q := r.URL.Query()
			if e := q.Get("error"); e != "" {
				callbackPage(w, false, "La plateforme a répondu : "+e)
				return
			}
			if err := m.pub.finish(r.Context(), platform, q.Get("state"), q.Get("code")); err != nil {
				callbackPage(w, false, err.Error())
				return
			}
			callbackPage(w, true, "Hune peut maintenant envoyer tes vidéos.")
		})
	}
}
