package gaming

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Services en ligne, tous optionnels :
//   - API Steam (clé gratuite : steamcommunity.com/dev/apikey) : bibliothèque complète,
//     succès, guides de la communauté.
//   - API YouTube Data v3 (clé gratuite dans Google Cloud) : vidéos les plus appréciées.
// Sans clé, l'outil fonctionne avec les fichiers locaux de Steam et propose des liens de recherche.

type Web struct {
	HTTP     *http.Client
	SteamAPI string // https://api.steampowered.com (remplaçable dans les tests)
	StoreAPI string // https://store.steampowered.com
	YouTube  string // https://www.googleapis.com/youtube/v3
}

func NewWeb() *Web {
	return &Web{
		HTTP:     &http.Client{Timeout: 20 * time.Second},
		SteamAPI: "https://api.steampowered.com", StoreAPI: "https://store.steampowered.com",
		YouTube: "https://www.googleapis.com/youtube/v3",
	}
}

func (w *Web) getJSON(ctx context.Context, u string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	res, err := w.HTTP.Do(req)
	if err != nil {
		return errors.New("service injoignable (connexion Internet ?)")
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		return errKey
	}
	if res.StatusCode != 200 {
		return httpStatus(res.StatusCode)
	}
	return json.NewDecoder(res.Body).Decode(out)
}

type httpStatus int

func (s httpStatus) Error() string { return fmt.Sprintf("le service a répondu %d", int(s)) }

var errKey = errors.New("clé refusée (vérifie-la dans les réglages)")

// ── Steam ──

type Profile struct {
	SteamID     string `json:"steamId"`
	PersonaName string `json:"personaName"`
	AvatarURL   string `json:"avatarUrl"`
	ProfileURL  string `json:"profileUrl"`
}

func (w *Web) Profile(ctx context.Context, key, steamID string) (*Profile, error) {
	var r struct {
		Response struct {
			Players []struct {
				PersonaName string `json:"personaname"`
				AvatarFull  string `json:"avatarfull"`
				ProfileURL  string `json:"profileurl"`
			} `json:"players"`
		} `json:"response"`
	}
	u := w.SteamAPI + "/ISteamUser/GetPlayerSummaries/v2/?" + url.Values{"key": {key}, "steamids": {steamID}}.Encode()
	if err := w.getJSON(ctx, u, &r); err != nil {
		return nil, err
	}
	if len(r.Response.Players) == 0 {
		return nil, errors.New("compte Steam introuvable (SteamID ?)")
	}
	p := r.Response.Players[0]
	return &Profile{SteamID: steamID, PersonaName: p.PersonaName, AvatarURL: p.AvatarFull, ProfileURL: p.ProfileURL}, nil
}

// OwnedGames : toute la bibliothèque (y compris les jeux jamais installés sur ce PC).
// Le profil doit avoir « Détails des jeux » en public, sinon la liste revient vide.
func (w *Web) OwnedGames(ctx context.Context, key, steamID string) ([]Game, error) {
	var r struct {
		Response struct {
			Games []struct {
				AppID           int    `json:"appid"`
				Name            string `json:"name"`
				PlaytimeForever int    `json:"playtime_forever"`
				Playtime2Weeks  int    `json:"playtime_2weeks"`
				LastPlayed      int64  `json:"rtime_last_played"`
			} `json:"games"`
		} `json:"response"`
	}
	u := w.SteamAPI + "/IPlayerService/GetOwnedGames/v1/?" + url.Values{"key": {key}, "steamid": {steamID}, "include_appinfo": {"1"}, "include_played_free_games": {"1"}}.Encode()
	if err := w.getJSON(ctx, u, &r); err != nil {
		return nil, err
	}
	out := make([]Game, 0, len(r.Response.Games))
	for _, g := range r.Response.Games {
		x := Game{AppID: g.AppID, Name: g.Name, PlaytimeMinutes: g.PlaytimeForever, Playtime2Weeks: g.Playtime2Weeks, HeaderURL: HeaderURL(g.AppID)}
		if g.LastPlayed > 0 {
			t := time.Unix(g.LastPlayed, 0).UTC()
			x.LastPlayed = &t
		}
		out = append(out, x)
	}
	return out, nil
}

// AppName : nom d'un jeu via la boutique Steam (sans clé). Sert pour les jeux joués mais désinstallés.
func (w *Web) AppName(ctx context.Context, appID int) (string, error) {
	var r map[string]struct {
		Success bool `json:"success"`
		Data    struct {
			Name string `json:"name"`
		} `json:"data"`
	}
	id := strconv.Itoa(appID)
	if err := w.getJSON(ctx, w.StoreAPI+"/api/appdetails?filters=basic&appids="+id, &r); err != nil {
		return "", err
	}
	if !r[id].Success {
		return "", errors.New("jeu inconnu de la boutique")
	}
	return r[id].Data.Name, nil
}

type Achievement struct {
	APIName     string     `json:"apiName"`
	Name        string     `json:"name"`
	Description string     `json:"description"`
	Achieved    bool       `json:"achieved"`
	UnlockedAt  *time.Time `json:"unlockedAt"`
	IconURL     string     `json:"iconUrl"`
}

// Achievements : succès d'un jeu pour ce compte (noms en français quand ils existent).
func (w *Web) Achievements(ctx context.Context, key, steamID string, appID int) ([]Achievement, error) {
	var player struct {
		PlayerStats struct {
			Success      bool `json:"success"`
			Achievements []struct {
				APIName    string `json:"apiname"`
				Achieved   int    `json:"achieved"`
				UnlockTime int64  `json:"unlocktime"`
			} `json:"achievements"`
		} `json:"playerstats"`
	}
	q := url.Values{"key": {key}, "steamid": {steamID}, "appid": {strconv.Itoa(appID)}, "l": {"french"}}
	if err := w.getJSON(ctx, w.SteamAPI+"/ISteamUserStats/GetPlayerAchievements/v1/?"+q.Encode(), &player); errors.Is(err, httpStatus(400)) {
		return []Achievement{}, nil // réponse de Steam pour un jeu qui n'a aucun succès
	} else if errors.Is(err, errKey) {
		// Steam refuse de la même façon une mauvaise clé et un profil dont les jeux sont privés.
		if _, kerr := w.Profile(ctx, key, steamID); kerr == nil {
			return nil, errors.New("Steam garde tes succès privés : sur ton profil Steam, mets « Détails des jeux » sur Public")
		}
		return nil, err
	} else if err != nil {
		return nil, err
	}
	var schema struct {
		Game struct {
			Stats struct {
				Achievements []struct {
					Name        string `json:"name"`
					DisplayName string `json:"displayName"`
					Description string `json:"description"`
					Icon        string `json:"icon"`
					IconGray    string `json:"icongray"`
				} `json:"achievements"`
			} `json:"availableGameStats"`
		} `json:"game"`
	}
	q2 := url.Values{"key": {key}, "appid": {strconv.Itoa(appID)}, "l": {"french"}}
	_ = w.getJSON(ctx, w.SteamAPI+"/ISteamUserStats/GetSchemaForGame/v2/?"+q2.Encode(), &schema)
	info := map[string]int{}
	for i, a := range schema.Game.Stats.Achievements {
		info[a.Name] = i
	}
	out := []Achievement{}
	for _, a := range player.PlayerStats.Achievements {
		x := Achievement{APIName: a.APIName, Name: a.APIName, Achieved: a.Achieved == 1}
		if a.UnlockTime > 0 {
			t := time.Unix(a.UnlockTime, 0).UTC()
			x.UnlockedAt = &t
		}
		if i, ok := info[a.APIName]; ok {
			s := schema.Game.Stats.Achievements[i]
			x.Name, x.Description = s.DisplayName, s.Description
			x.IconURL = s.IconGray
			if x.Achieved {
				x.IconURL = s.Icon
			}
		}
		out = append(out, x)
	}
	return out, nil
}

// ── Recherche ──

// Source : un résultat de recherche (vidéo, guide, note perso) qu'on peut donner à l'IA.
type Source struct {
	Kind        string `json:"kind"` // "youtube", "guide", "note"
	ID          string `json:"id"`
	Title       string `json:"title"`
	URL         string `json:"url"`
	Author      string `json:"author"`
	Description string `json:"description"`
	Thumbnail   string `json:"thumbnail"`
	Score       int    `json:"score"`     // j'aime (YouTube) ou votes positifs (guides)
	Views       int    `json:"views"`     // vues (YouTube)
	Published   string `json:"published"` // date ISO
}

// YouTubeSearch : vidéos pertinentes, puis triées par nombre de « j'aime ».
func (w *Web) YouTubeSearch(ctx context.Context, key, query string) ([]Source, error) {
	var s struct {
		Items []struct {
			ID struct {
				VideoID string `json:"videoId"`
			} `json:"id"`
		} `json:"items"`
	}
	q := url.Values{"key": {key}, "part": {"id"}, "type": {"video"}, "q": {query}, "maxResults": {"15"}, "relevanceLanguage": {"fr"}, "safeSearch": {"moderate"}}
	if err := w.getJSON(ctx, w.YouTube+"/search?"+q.Encode(), &s); err != nil {
		return nil, err
	}
	var ids []string
	for _, it := range s.Items {
		if it.ID.VideoID != "" {
			ids = append(ids, it.ID.VideoID)
		}
	}
	if len(ids) == 0 {
		return []Source{}, nil
	}
	var v struct {
		Items []struct {
			ID      string `json:"id"`
			Snippet struct {
				Title        string `json:"title"`
				Description  string `json:"description"`
				ChannelTitle string `json:"channelTitle"`
				PublishedAt  string `json:"publishedAt"`
				Thumbnails   struct {
					Medium struct {
						URL string `json:"url"`
					} `json:"medium"`
				} `json:"thumbnails"`
			} `json:"snippet"`
			Statistics struct {
				ViewCount string `json:"viewCount"`
				LikeCount string `json:"likeCount"`
			} `json:"statistics"`
		} `json:"items"`
	}
	q2 := url.Values{"key": {key}, "part": {"snippet,statistics"}, "id": {strings.Join(ids, ",")}}
	if err := w.getJSON(ctx, w.YouTube+"/videos?"+q2.Encode(), &v); err != nil {
		return nil, err
	}
	out := []Source{}
	for _, it := range v.Items {
		likes, _ := strconv.Atoi(it.Statistics.LikeCount)
		views, _ := strconv.Atoi(it.Statistics.ViewCount)
		out = append(out, Source{
			Kind: "youtube", ID: it.ID, Title: it.Snippet.Title, URL: "https://www.youtube.com/watch?v=" + it.ID,
			Author: it.Snippet.ChannelTitle, Description: clip(it.Snippet.Description, 600), Thumbnail: it.Snippet.Thumbnails.Medium.URL,
			Score: likes, Views: views, Published: it.Snippet.PublishedAt,
		})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Score > out[j].Score })
	if len(out) > 8 {
		out = out[:8]
	}
	return out, nil
}

// SteamGuides : guides de la communauté Steam pour ce jeu, les mieux notés d'abord.
func (w *Web) SteamGuides(ctx context.Context, key string, appID int, query string) ([]Source, error) {
	var r struct {
		Response struct {
			Files []struct {
				ID          string `json:"publishedfileid"`
				Title       string `json:"title"`
				Short       string `json:"short_description"`
				Description string `json:"file_description"`
				Preview     string `json:"preview_url"`
				Views       int    `json:"views"`
				Created     int64  `json:"time_created"`
				VoteData    struct {
					VotesUp int `json:"votes_up"`
				} `json:"vote_data"`
			} `json:"publishedfiledetails"`
		} `json:"response"`
	}
	q := url.Values{
		"key": {key}, "appid": {strconv.Itoa(appID)}, "search_text": {query},
		"query_type": {"12"}, // classés par pertinence du texte
		"filetype":   {"10"}, // tous les guides
		"numperpage": {"12"}, "return_vote_data": {"1"}, "return_short_description": {"1"}, "return_previews": {"1"},
	}
	if err := w.getJSON(ctx, w.SteamAPI+"/IPublishedFileService/QueryFiles/v1/?"+q.Encode(), &r); err != nil {
		return nil, err
	}
	out := []Source{}
	for _, f := range r.Response.Files {
		desc := f.Short
		if desc == "" {
			desc = f.Description
		}
		s := Source{Kind: "guide", ID: f.ID, Title: f.Title, URL: "https://steamcommunity.com/sharedfiles/filedetails/?id=" + f.ID,
			Description: clip(desc, 600), Thumbnail: f.Preview, Score: f.VoteData.VotesUp, Views: f.Views}
		if f.Created > 0 {
			s.Published = time.Unix(f.Created, 0).UTC().Format(time.RFC3339)
		}
		out = append(out, s)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Score > out[j].Score })
	if len(out) > 8 {
		out = out[:8]
	}
	return out, nil
}

// Liens de recherche à ouvrir dans le navigateur quand aucune clé n'est réglée.
func YouTubeSearchURL(query string) string {
	return "https://www.youtube.com/results?" + url.Values{"search_query": {query}}.Encode()
}

func SteamGuidesURL(appID int, query string) string {
	return "https://steamcommunity.com/app/" + strconv.Itoa(appID) + "/guides/?" + url.Values{"searchText": {query}, "browsefilter": {"toprated"}}.Encode()
}

func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if len([]rune(s)) <= n {
		return s
	}
	return string([]rune(s)[:n]) + "…"
}
