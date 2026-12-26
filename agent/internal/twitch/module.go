package twitch

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/hoyezkillian/hune/agent/internal/env"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Settings : rangé dans twitch.json (lisible par toi seul).
type Settings struct {
	ClientID     string    `json:"clientId"`
	ClientSecret string    `json:"clientSecret"`
	Channel      string    `json:"channel"`        // nom de la chaîne, ex. "keywoz"
	User         *UserAuth `json:"user,omitempty"` // ton compte connecté (oauth.go)
}

// Overview : ce que renvoie GET /api/twitch.
type Overview struct {
	Configured bool       `json:"configured"`
	Channel    string     `json:"channel"`
	ClientHint string     `json:"clientHint"` // fin de l'identifiant client, pour le reconnaître
	Account    *Account   `json:"account"`    // compte connecté (« Se connecter avec Twitch »), null sinon
	AuthError  string     `json:"authError"`  // dernier échec de connexion du compte
	Error      string     `json:"error"`
	UpdatedAt  *time.Time `json:"updatedAt"`

	User     *User     `json:"user"`
	Live     *Live     `json:"live"`
	Info     *Info     `json:"info"`
	Vods     []Video   `json:"vods"`
	Clips    []Clip    `json:"clips"`
	Schedule []Segment `json:"schedule"`
	Sessions []Session `json:"sessions"`
	Plans    []Plan    `json:"plans"`
	Ideas    []Idea    `json:"ideas"`
	Stats    Stats     `json:"stats"`
}

type User struct {
	Login           string    `json:"login"`
	DisplayName     string    `json:"displayName"`
	Description     string    `json:"description"`
	ProfileImageURL string    `json:"profileImageUrl"`
	BroadcasterType string    `json:"broadcasterType"` // "", "affiliate", "partner"
	CreatedAt       time.Time `json:"createdAt"`
}

type Live struct {
	Title        string    `json:"title"`
	GameName     string    `json:"gameName"`
	ViewerCount  int       `json:"viewerCount"`
	StartedAt    time.Time `json:"startedAt"`
	ThumbnailURL string    `json:"thumbnailUrl"`
}

type Info struct {
	Title    string   `json:"title"`
	GameName string   `json:"gameName"`
	Tags     []string `json:"tags"`
}

type Video struct {
	ID              string    `json:"id"`
	Title           string    `json:"title"`
	URL             string    `json:"url"`
	ThumbnailURL    string    `json:"thumbnailUrl"`
	ViewCount       int       `json:"viewCount"`
	DurationSeconds int       `json:"durationSeconds"`
	CreatedAt       time.Time `json:"createdAt"`
}

type Clip struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	URL          string    `json:"url"`
	ThumbnailURL string    `json:"thumbnailUrl"`
	ViewCount    int       `json:"viewCount"`
	CreatorName  string    `json:"creatorName"`
	Duration     float64   `json:"duration"`
	CreatedAt    time.Time `json:"createdAt"`
}

type Segment struct {
	ID       string     `json:"id"`
	Title    string     `json:"title"`
	Start    time.Time  `json:"start"`
	End      *time.Time `json:"end"`
	Category string     `json:"category"`
	Canceled bool       `json:"canceled"`
}

// Stats : chiffres clés des 30 derniers jours.
type Stats struct {
	Streams30d     int     `json:"streams30d"`     // rediffusions publiées
	Hours30d       float64 `json:"hours30d"`       // heures de live
	Views30d       int     `json:"views30d"`       // vues des rediffusions
	AvgViewers30d  int     `json:"avgViewers30d"`  // moyenne des lives vus par l'agent
	PeakViewers30d int     `json:"peakViewers30d"` // record des lives vus par l'agent
}

type Module struct {
	path  string
	store *Store
	chat  *chat

	overlay *overlay // le chat dans les scènes OBS (overlay.go)

	// OnMessage reçoit chaque message du chat, à la suite et hors de tout verrou.
	// À poser avant Run. Un traitement long retarderait les messages suivants.
	OnMessage func(ChatMessage)

	mu      sync.Mutex
	s       Settings
	client  *Client
	remote  Overview // dernière lecture de Twitch (sans les données locales)
	wake    chan struct{}
	userID  string
	lastErr string
	pending map[string]pendingAuth // connexions Twitch en cours (oauth.go)
	authErr string
	top     []Category // catégories les plus regardées (top.go)
	topAt   time.Time
}

// New charge twitch.json et ouvre twitch.db.
func New(settingsPath, dbPath string) (*Module, error) {
	m := &Module{path: settingsPath, wake: make(chan struct{}, 1), chat: newChat(), overlay: loadOverlay(filepath.Join(filepath.Dir(settingsPath), "chat-obs.json"))}
	if b, err := os.ReadFile(settingsPath); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("twitch.json : %v", err)
		}
	}
	if id, secret := env.Get("HUNE_TWITCH_CLIENT_ID"), env.Get("HUNE_TWITCH_CLIENT_SECRET"); id != "" && secret != "" {
		m.s.ClientID, m.s.ClientSecret = id, secret
	}
	m.resetClient()
	m.chat.setChannel(m.s.Channel)
	st, err := OpenStore(dbPath)
	m.store = st
	return m, err
}

func (m *Module) resetClient() {
	m.client = nil
	if m.s.ClientID != "" && m.s.ClientSecret != "" {
		m.client = NewClient(m.s.ClientID, m.s.ClientSecret)
	}
	m.userID, m.remote, m.lastErr = "", Overview{}, ""
}

func (m *Module) configured() bool { return m.client != nil && m.s.Channel != "" }

// Run relit Twitch toutes les 2 minutes (et tout de suite après un changement de réglages).
// Le chat, lui, est suivi en continu.
func (m *Module) Run(ctx context.Context) {
	go m.chat.run(ctx, m.OnMessage)
	t := time.NewTicker(2 * time.Minute)
	defer t.Stop()
	for {
		m.refresh(ctx)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-m.wake:
		}
	}
}

func (m *Module) refresh(ctx context.Context) {
	m.mu.Lock()
	c, channel, userID := m.client, m.s.Channel, m.userID
	ok := m.configured()
	m.mu.Unlock()
	if !ok {
		return
	}
	ov, uid, err := fetch(ctx, c, channel, userID)
	if err == nil && ov.Live != nil && m.store != nil && ov.liveID != "" {
		if err := m.store.RecordSample(ctx, helixStream{ID: ov.liveID, Title: ov.Live.Title, GameName: ov.Live.GameName, ViewerCount: ov.Live.ViewerCount, StartedAt: ov.Live.StartedAt}, time.Now()); err != nil {
			log.Printf("twitch (sessions) : %v", err)
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.client != c { // réglages changés pendant la lecture : on jette ce résultat
		return
	}
	if err != nil {
		m.lastErr = err.Error()
		return
	}
	now := time.Now().UTC()
	ov.UpdatedAt = &now
	m.remote, m.userID, m.lastErr = ov.Overview, uid, ""
}

type fetched struct {
	Overview
	liveID string
}

// fetch lit tout ce qui est public sur la chaîne.
func fetch(ctx context.Context, c *Client, channel, userID string) (fetched, string, error) {
	var out fetched
	var users []helixUser
	if _, err := c.get(ctx, "/users", url.Values{"login": {channel}}, &users); err != nil {
		return out, "", err
	}
	if len(users) == 0 {
		return out, "", errors.New("chaîne « " + channel + " » introuvable sur Twitch")
	}
	u := users[0]
	userID = u.ID
	out.User = &User{Login: u.Login, DisplayName: u.DisplayName, Description: u.Description, ProfileImageURL: u.ProfileImageURL, BroadcasterType: u.BroadcasterType, CreatedAt: u.CreatedAt}

	var streams []helixStream
	if _, err := c.get(ctx, "/streams", url.Values{"user_id": {userID}}, &streams); err != nil {
		return out, userID, err
	}
	if len(streams) > 0 {
		s := streams[0]
		out.liveID = s.ID
		out.Live = &Live{Title: s.Title, GameName: s.GameName, ViewerCount: s.ViewerCount, StartedAt: s.StartedAt, ThumbnailURL: thumb(s.ThumbnailURL)}
	}

	var ch []helixChannel
	if _, err := c.get(ctx, "/channels", url.Values{"broadcaster_id": {userID}}, &ch); err != nil {
		return out, userID, err
	}
	if len(ch) > 0 {
		out.Info = &Info{Title: ch[0].Title, GameName: ch[0].GameName, Tags: ch[0].Tags}
		if out.Info.Tags == nil {
			out.Info.Tags = []string{}
		}
	}

	var vids []helixVideo
	if _, err := c.get(ctx, "/videos", url.Values{"user_id": {userID}, "type": {"archive"}, "first": {"30"}}, &vids); err != nil {
		return out, userID, err
	}
	out.Vods = []Video{}
	for _, v := range vids {
		out.Vods = append(out.Vods, Video{ID: v.ID, Title: v.Title, URL: v.URL, ThumbnailURL: thumb(v.ThumbnailURL), ViewCount: v.ViewCount, DurationSeconds: ParseDuration(v.Duration), CreatedAt: v.CreatedAt})
	}

	// Clips les plus vus des 30 derniers jours
	var clips []helixClip
	since := time.Now().AddDate(0, 0, -30).UTC().Format(time.RFC3339)
	if _, err := c.get(ctx, "/clips", url.Values{"broadcaster_id": {userID}, "first": {"8"}, "started_at": {since}}, &clips); err != nil {
		return out, userID, err
	}
	out.Clips = []Clip{}
	for _, k := range clips {
		out.Clips = append(out.Clips, Clip{ID: k.ID, Title: k.Title, URL: k.URL, ThumbnailURL: k.ThumbnailURL, ViewCount: k.ViewCount, CreatorName: k.CreatorName, Duration: k.Duration, CreatedAt: k.CreatedAt})
	}

	// Planning public (404 = aucun planning publié sur Twitch)
	var sched helixSchedule
	out.Schedule = []Segment{}
	if found, err := c.get(ctx, "/schedule", url.Values{"broadcaster_id": {userID}, "first": {"10"}}, &sched); err != nil {
		return out, userID, err
	} else if found {
		for _, s := range sched.Segments {
			seg := Segment{ID: s.ID, Title: s.Title, Start: s.StartTime, End: s.EndTime, Canceled: s.CanceledAt != nil}
			if s.Category != nil {
				seg.Category = s.Category.Name
			}
			out.Schedule = append(out.Schedule, seg)
		}
	}
	return out, userID, nil
}

// ComputeStats calcule les chiffres des 30 derniers jours.
func ComputeStats(vods []Video, sessions []Session, now time.Time) Stats {
	var st Stats
	from := now.AddDate(0, 0, -30)
	secs := 0
	for _, v := range vods {
		if v.CreatedAt.After(from) {
			st.Streams30d++
			secs += v.DurationSeconds
			st.Views30d += v.ViewCount
		}
	}
	st.Hours30d = float64(int(float64(secs)/360+0.5)) / 10
	n, sum := 0, 0
	for _, s := range sessions {
		if s.StartedAt.After(from) {
			n++
			sum += s.AvgViewers
			st.PeakViewers30d = max(st.PeakViewers30d, s.PeakViewers)
		}
	}
	if n > 0 {
		st.AvgViewers30d = (sum + n/2) / n
	}
	return st
}

func (m *Module) Overview(ctx context.Context) Overview {
	m.mu.Lock()
	ov := m.remote
	ov.Configured, ov.Channel, ov.Error = m.configured(), m.s.Channel, m.lastErr
	if m.s.ClientID != "" {
		ov.ClientHint = "…" + m.s.ClientID[max(0, len(m.s.ClientID)-4):]
	}
	if u := m.s.User; u != nil {
		ov.Account = &Account{Login: u.Login}
	}
	ov.AuthError = m.authErr
	m.mu.Unlock()
	if ov.Vods == nil {
		ov.Vods = []Video{}
	}
	if ov.Clips == nil {
		ov.Clips = []Clip{}
	}
	if ov.Schedule == nil {
		ov.Schedule = []Segment{}
	}
	ov.Sessions, ov.Plans, ov.Ideas = []Session{}, []Plan{}, []Idea{}
	if m.store != nil {
		if s, err := m.store.Sessions(ctx, 50); err == nil {
			ov.Sessions = s
		}
		if p, err := m.store.Plans(ctx, time.Now().Add(-24*time.Hour)); err == nil {
			ov.Plans = p
		}
		if i, err := m.store.Ideas(ctx); err == nil {
			ov.Ideas = i
		}
	}
	ov.Stats = ComputeStats(ov.Vods, ov.Sessions, time.Now())
	return ov
}

// channelName accepte le nom de la chaîne ou son adresse, telle qu'on la copie :
// https://www.twitch.tv/nom?sr=a, twitch.tv/nom, m.twitch.tv/nom/videos, @nom.
func channelName(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	_, after, isURL := strings.Cut(s, "twitch.tv/")
	if isURL {
		s = after
	}
	s, _, _ = strings.Cut(s, "?")
	if isURL {
		s, _, _ = strings.Cut(s, "/")
	}
	return strings.TrimPrefix(s, "@")
}

var channelRe = regexp.MustCompile(`^[a-zA-Z0-9_]{3,25}$`)

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	m.authRoutes(add)
	m.chatRoutes(add)
	m.sampleRoute(add)
	add("GET /api/twitch", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview(r.Context()))
	})
	add("PUT /api/twitch/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			ClientID     *string `json:"clientId"`
			ClientSecret *string `json:"clientSecret"` // absent = inchangé
			Channel      *string `json:"channel"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		m.mu.Lock()
		s := m.s
		if in.ClientID != nil {
			if id := strings.TrimSpace(*in.ClientID); id != s.ClientID {
				s.ClientID, s.User = id, nil // le compte connecté dépend de l'appli
			}
		}
		if in.ClientSecret != nil {
			s.ClientSecret = strings.TrimSpace(*in.ClientSecret)
		}
		if in.Channel != nil {
			ch := channelName(*in.Channel)
			if ch != "" && !channelRe.MatchString(ch) {
				m.mu.Unlock()
				httpx.Error(w, http.StatusBadRequest, "nom de chaîne invalide (lettres, chiffres et _ uniquement)")
				return
			}
			s.Channel = ch
		}
		b, _ := json.MarshalIndent(s, "", "  ")
		_ = os.MkdirAll(filepath.Dir(m.path), 0o700)
		if err := safefile.Write(m.path, b, 0o600); err != nil {
			m.mu.Unlock()
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer les réglages")
			return
		}
		m.s = s
		m.resetClient()
		m.mu.Unlock()
		m.chat.setChannel(s.Channel)
		select { // relire Twitch tout de suite
		case m.wake <- struct{}{}:
		default:
		}
		w.WriteHeader(http.StatusNoContent)
	})

	add("POST /api/twitch/plans", func(w http.ResponseWriter, r *http.Request) {
		var p Plan
		if !httpx.Decode(w, r, 8192, &p) || !m.need(w) {
			return
		}
		p.Title, p.Game, p.Notes = strings.TrimSpace(p.Title), strings.TrimSpace(p.Game), strings.TrimSpace(p.Notes)
		if p.Title == "" || utf8.RuneCountInString(p.Title) > 140 || p.Start.IsZero() || utf8.RuneCountInString(p.Notes) > 2000 {
			httpx.Error(w, http.StatusBadRequest, "titre (140 caractères max) et date obligatoires")
			return
		}
		if p.DurationMinutes <= 0 || p.DurationMinutes > 24*60 {
			p.DurationMinutes = 180
		}
		out, err := m.store.AddPlan(r.Context(), p)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusCreated)
		httpx.JSON(w, out)
	})
	add("POST /api/twitch/ideas", func(w http.ResponseWriter, r *http.Request) {
		var i Idea
		if !httpx.Decode(w, r, 8192, &i) || !m.need(w) {
			return
		}
		i.Title, i.Notes = strings.TrimSpace(i.Title), strings.TrimSpace(i.Notes)
		if i.Title == "" || utf8.RuneCountInString(i.Title) > 140 || utf8.RuneCountInString(i.Notes) > 4000 || len(i.Tags) > 10 {
			httpx.Error(w, http.StatusBadRequest, "titre obligatoire (140 caractères max)")
			return
		}
		i.Status = "idea"
		out, err := m.store.AddIdea(r.Context(), i)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusCreated)
		httpx.JSON(w, out)
	})
	add("PUT /api/twitch/ideas/{id}", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Status string `json:"status"`
		}
		if !httpx.Decode(w, r, 1024, &in) || !m.need(w) {
			return
		}
		if in.Status != "idea" && in.Status != "planned" && in.Status != "done" {
			httpx.Error(w, http.StatusBadRequest, "status: idea, planned ou done")
			return
		}
		if ok, err := m.store.SetIdeaStatus(r.Context(), r.PathValue("id"), in.Status); err != nil || !ok {
			httpx.Error(w, http.StatusNotFound, "idée introuvable")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	for _, table := range []string{"plans", "ideas"} {
		add("DELETE /api/twitch/"+table+"/{id}", func(w http.ResponseWriter, r *http.Request) {
			if !m.need(w) {
				return
			}
			if ok, err := m.store.Delete(r.Context(), table, r.PathValue("id")); err != nil || !ok {
				httpx.Error(w, http.StatusNotFound, "introuvable")
				return
			}
			w.WriteHeader(http.StatusNoContent)
		})
	}
}

func (m *Module) need(w http.ResponseWriter) bool {
	if m.store == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "base twitch.db indisponible")
		return false
	}
	return true
}
