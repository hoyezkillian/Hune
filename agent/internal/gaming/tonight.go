package gaming

// « À quoi je joue ce soir ? » et promos de la liste de souhaits.
//
// Tout vient de services publics de Steam, sans clé :
//   - IStoreBrowseService/GetItems : genres, prix et promos, 50 jeux par demande ;
//   - IWishlistService/GetWishlist : la liste de souhaits, si le profil la montre.
// L'agent prépare les données (durée d'une partie, promos) ; le choix du jeu se fait
// dans la page (web/src/modules/gaming/tonight.ts), pour marcher aussi dans la démo.

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

const (
	storeBatch   = 50
	storeAssets  = "https://shared.akamai.steamstatic.com/store_item_assets/"
	dealsMaxAge  = 3 * time.Hour
	dealsRetry   = 30 * time.Minute // liste vide ou panne : on revérifie plus tôt
	minOwnGames  = 2                // parties à avoir faites avant de se fier à ses propres durées
	storeCountry = "FR"             // prix en euros
)

const infoSchema = `
CREATE TABLE IF NOT EXISTS app_info (app_id INTEGER PRIMARY KEY, is_game INTEGER NOT NULL, tags TEXT NOT NULL, header TEXT NOT NULL);
`

// cents : Steam envoie ces prix tantôt en texte ("2249"), tantôt en nombre.
type cents int

func (c *cents) UnmarshalJSON(b []byte) error {
	n, err := strconv.Atoi(strings.Trim(string(b), `"`))
	*c = cents(n)
	return err
}

// StoreItem : ce que la boutique dit d'un jeu.
type StoreItem struct {
	AppID   int    `json:"appid"` // « id » vaut 0 pour un jeu retiré de la boutique
	Success int    `json:"success"`
	Type    int    `json:"type"` // 0 = jeu, puis démo, mod, film, DLC, logiciel…
	Name    string `json:"name"`
	Tags    []struct {
		ID     int `json:"tagid"`
		Weight int `json:"weight"`
	} `json:"tags"`
	Assets struct {
		Format string `json:"asset_url_format"`
		Header string `json:"header"`
	} `json:"assets"`
	Offer *struct {
		Final     cents `json:"final_price_in_cents"`
		Original  cents `json:"original_price_in_cents"`
		Percent   int   `json:"discount_pct"`
		Discounts []struct {
			End int64 `json:"discount_end_date"`
		} `json:"active_discounts"`
	} `json:"best_purchase_option"`
}

// Header : bannière du jeu. Les jeux récents n'ont plus d'image à l'ancienne adresse.
func (it StoreItem) Header() string {
	if it.Assets.Format == "" || it.Assets.Header == "" {
		return HeaderURL(it.AppID)
	}
	return storeAssets + strings.ReplaceAll(it.Assets.Format, "${FILENAME}", it.Assets.Header)
}

// StoreItems interroge la boutique par lots. En cas d'erreur, renvoie ce qui a déjà été lu.
func (w *Web) StoreItems(ctx context.Context, ids []int) ([]StoreItem, error) {
	var out []StoreItem
	for len(ids) > 0 {
		n := min(storeBatch, len(ids))
		type id struct {
			AppID int `json:"appid"`
		}
		list := make([]id, n)
		for i, x := range ids[:n] {
			list[i] = id{x}
		}
		ids = ids[n:]
		in, _ := json.Marshal(map[string]any{
			"ids":          list,
			"context":      map[string]any{"language": "french", "country_code": storeCountry},
			"data_request": map[string]any{"include_assets": true, "include_tag_count": 12},
		})
		var r struct {
			Response struct {
				Items []StoreItem `json:"store_items"`
			} `json:"response"`
		}
		if err := w.getJSON(ctx, w.SteamAPI+"/IStoreBrowseService/GetItems/v1/?"+url.Values{"input_json": {string(in)}}.Encode(), &r); err != nil {
			return out, err
		}
		out = append(out, r.Response.Items...)
	}
	return out, nil
}

// Wishlist : numéros des jeux de la liste de souhaits. Steam répond la même chose
// (rien) pour une liste vide et pour un profil privé.
func (w *Web) Wishlist(ctx context.Context, steamID string) ([]int, error) {
	var r struct {
		Response struct {
			Items []struct {
				AppID int `json:"appid"`
			} `json:"items"`
		} `json:"response"`
	}
	if err := w.getJSON(ctx, w.SteamAPI+"/IWishlistService/GetWishlist/v1/?"+url.Values{"steamid": {steamID}}.Encode(), &r); err != nil {
		return nil, err
	}
	ids := make([]int, 0, len(r.Response.Items))
	for _, it := range r.Response.Items {
		ids = append(ids, it.AppID)
	}
	return ids, nil
}

// ── Durée d'une partie ──

// Étiquettes de la boutique Steam qui en disent long sur la durée d'une partie.
var (
	longTags = map[int]bool{ // il faut du temps pour s'y plonger
		122: true, 4231: true, 4434: true, 4474: true, // RPG, action-RPG, JRPG, CRPG
		1695: true, 1662: true, 1702: true, // monde ouvert, survie, fabrication
		1670: true, 4364: true, 12472: true, // 4X, grande stratégie, gestion
	}
	shortTags = map[int]bool{ // une partie se finit vite
		1716: true, 3959: true, 1773: true, 1664: true, 1625: true, // roguelike, roguelite, arcade, réflexion, plateforme
		1666: true, 32322: true, 597: true, // cartes, construction de deck, occasionnel
		701: true, 699: true, 1743: true, 1663: true, 1775: true, 176981: true, // sport, course, combat, FPS, JcJ, battle royale
	}
	softwareTags = map[int]bool{87: true, 8013: true} // utilitaires, logiciels
)

// genreMinutes estime une partie confortable d'après les étiquettes (de la plus
// représentative à la moins) : les 6 premières votent. 0 = on ne sait pas.
func genreMinutes(tags []int) int {
	long, short := 0, 0
	for i, t := range tags {
		if i == 6 {
			break
		}
		if longTags[t] {
			long++
		}
		if shortTags[t] {
			short++
		}
	}
	switch {
	case long == 0 && short == 0:
		return 0
	case short > long:
		return 30
	case long > short:
		return 90
	}
	return 60
}

// ownMinutes : durée habituelle (médiane) des parties de l'utilisateur, par jeu.
func ownMinutes(sessions []Session) map[int]int {
	per := map[int][]int{}
	for _, s := range sessions {
		if s.Minutes >= 5 { // un lancement raté n'est pas une partie
			per[s.AppID] = append(per[s.AppID], s.Minutes)
		}
	}
	out := map[int]int{}
	for id, m := range per {
		if len(m) >= minOwnGames {
			sort.Ints(m)
			out[id] = (m[(len(m)-1)/2] + m[len(m)/2]) / 2
		}
	}
	return out
}

type appInfo struct {
	IsGame bool
	Tags   []int
	Header string // bannière
}

func (s *Store) AppInfo(ctx context.Context) map[int]appInfo {
	out := map[int]appInfo{}
	rows, err := s.db.QueryContext(ctx, `SELECT app_id, is_game, tags, header FROM app_info`)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var id int
		var t appInfo
		var raw string
		if rows.Scan(&id, &t.IsGame, &raw, &t.Header) == nil {
			_ = json.Unmarshal([]byte(raw), &t.Tags)
			out[id] = t
		}
	}
	return out
}

func (s *Store) SetAppInfo(ctx context.Context, id int, t appInfo) {
	raw, _ := json.Marshal(t.Tags)
	_, _ = s.db.ExecContext(ctx, `INSERT OR REPLACE INTO app_info (app_id, is_game, tags, header) VALUES (?, ?, ?, ?)`, id, t.IsGame, string(raw), t.Header)
}

func readInfo(it StoreItem) appInfo {
	sort.SliceStable(it.Tags, func(i, j int) bool { return it.Tags[i].Weight > it.Tags[j].Weight })
	t := appInfo{IsGame: it.Type <= 2, Tags: []int{}, Header: it.Header()} // jeu, démo ou mod
	for _, x := range it.Tags {
		t.Tags = append(t.Tags, x.ID)
		if softwareTags[x.ID] {
			t.IsGame = false
		}
	}
	return t
}

// enrich ajoute à la bibliothèque la durée d'une partie. Les étiquettes sont lues une
// seule fois par jeu, puis gardées en base.
func (m *Module) enrich(ctx context.Context, lib []Game) []Game {
	if m.store == nil {
		return lib
	}
	tags := m.store.AppInfo(ctx)
	var missing []int
	for _, g := range lib {
		if _, ok := tags[g.AppID]; !ok && g.AppID > 0 {
			missing = append(missing, g.AppID)
		}
	}
	if len(missing) > 0 {
		items, _ := m.web.StoreItems(ctx, missing) // en panne : on réessaie au prochain tour
		for _, it := range items {
			t := appInfo{IsGame: true, Tags: []int{}} // retiré de la boutique : on n'en saura pas plus
			if it.Success == 1 {
				t = readInfo(it)
			}
			tags[it.AppID] = t
			m.store.SetAppInfo(ctx, it.AppID, t)
		}
	}
	sessions, _ := m.store.Sessions(ctx, time.Now().AddDate(0, -6, 0), 2000)
	own := ownMinutes(sessions)

	out := make([]Game, len(lib)) // copie : l'ancienne liste est peut-être en cours de lecture
	for i, g := range lib {
		t, known := tags[g.AppID]
		g.NotAGame = known && !t.IsGame
		if t.Header != "" {
			g.HeaderURL = t.Header
		}
		if n := own[g.AppID]; n > 0 {
			g.TypicalMinutes, g.TypicalFrom = n, "sessions"
		} else if n := genreMinutes(t.Tags); n > 0 {
			g.TypicalMinutes, g.TypicalFrom = n, "genre"
		}
		out[i] = g
	}
	return out
}

// ── Promos ──

type Deal struct {
	AppID         int        `json:"appId"`
	Name          string     `json:"name"`
	HeaderURL     string     `json:"headerUrl"`
	FinalCents    int        `json:"finalCents"`
	OriginalCents int        `json:"originalCents"`
	Percent       int        `json:"percent"`
	EndsAt        *time.Time `json:"endsAt"`
}

// Deals : GET /api/gaming/deals.
type Deals struct {
	// "loading", "ok", "no_account" (Steam introuvable), "empty" (liste vide ou privée), "error"
	State     string     `json:"state"`
	Wishlist  int        `json:"wishlist"` // jeux dans la liste de souhaits
	Items     []Deal     `json:"items"`    // ceux en promo, la plus forte d'abord
	Error     string     `json:"error"`
	UpdatedAt *time.Time `json:"updatedAt"`

	steamID string
}

func findDeals(items []StoreItem) []Deal {
	out := []Deal{}
	for _, it := range items {
		if it.Success != 1 || it.Offer == nil || it.Offer.Percent <= 0 {
			continue
		}
		d := Deal{AppID: it.AppID, Name: it.Name, HeaderURL: it.Header(), FinalCents: int(it.Offer.Final), OriginalCents: int(it.Offer.Original), Percent: it.Offer.Percent}
		for _, x := range it.Offer.Discounts {
			if t := time.Unix(x.End, 0).UTC(); x.End > 0 && (d.EndsAt == nil || t.Before(*d.EndsAt)) {
				d.EndsAt = &t
			}
		}
		out = append(out, d)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Percent > out[j].Percent })
	return out
}

// refreshDeals relit la liste de souhaits si elle date (ou si force).
func (m *Module) refreshDeals(ctx context.Context, force bool) Deals {
	m.dealsMu.Lock() // une seule lecture à la fois
	defer m.dealsMu.Unlock()
	m.mu.Lock()
	old, steamID := m.deals, m.steam.SteamID
	m.mu.Unlock()

	maxAge := dealsMaxAge
	if old.State != "ok" {
		maxAge = dealsRetry
	}
	if !force && old.steamID == steamID && old.UpdatedAt != nil && time.Since(*old.UpdatedAt) < maxAge {
		return old
	}
	d := m.readDeals(ctx, steamID)
	if d.State == "error" && old.steamID == steamID && len(old.Items) > 0 {
		d.Items, d.Wishlist = old.Items, old.Wishlist // Steam en panne : on garde les dernières promos vues
	}
	now := time.Now().UTC()
	d.UpdatedAt, d.steamID = &now, steamID
	m.mu.Lock()
	m.deals = d
	m.mu.Unlock()
	return d
}

func (m *Module) readDeals(ctx context.Context, steamID string) Deals {
	d := Deals{Items: []Deal{}}
	if steamID == "" {
		d.State = "no_account"
		return d
	}
	ids, err := m.web.Wishlist(ctx, steamID)
	if err == nil && len(ids) == 0 {
		d.State = "empty"
		return d
	}
	var items []StoreItem
	if err == nil {
		d.Wishlist = len(ids)
		items, err = m.web.StoreItems(ctx, ids)
	}
	if err != nil {
		d.State, d.Error = "error", err.Error()
		return d
	}
	d.State, d.Items = "ok", findDeals(items)
	return d
}

func (m *Module) dealsRoutes(add func(string, http.HandlerFunc)) {
	add("GET /api/gaming/deals", func(w http.ResponseWriter, _ *http.Request) {
		m.mu.Lock()
		d := m.deals
		m.mu.Unlock()
		if d.State == "" { // Steam pas encore lu depuis le lancement
			d.State, d.Items = "loading", []Deal{}
		}
		httpx.JSON(w, d)
	})
	add("POST /api/gaming/deals/refresh", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.refreshDeals(r.Context(), true))
	})
}
