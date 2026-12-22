package gaming

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

// Réponses au format réel de Steam : prix en texte, jeu à venir sans prix, jeu retiré.
const storeJSON = `{"response":{"store_items":[
	{"item_type":0,"id":1145350,"appid":1145350,"success":1,"type":0,"name":"Hades II","assets":{"asset_url_format":"steam/apps/1145350/${FILENAME}?t=1","header":"abc/header.jpg"},
	 "tags":[{"tagid":122,"weight":300},{"tagid":1716,"weight":900},{"tagid":1773,"weight":800}],
	 "best_purchase_option":{"final_price_in_cents":"2249","original_price_in_cents":"2999","discount_pct":25,"active_discounts":[{"discount_end_date":1800000000}]}},
	{"id":367520,"appid":367520,"success":1,"type":0,"name":"Hollow Knight","best_purchase_option":{"final_price_in_cents":740,"original_price_in_cents":1480,"discount_pct":50}},
	{"id":431960,"appid":431960,"success":1,"type":6,"name":"Wallpaper Engine","tags":[{"tagid":87,"weight":10}],"best_purchase_option":{"final_price_in_cents":"399"}},
	{"id":999,"appid":999,"success":1,"name":"À venir"},
	{"id":0,"appid":5,"success":15}
]}}`

func fakeSteamWeb(t *testing.T, wishlist *string, itemCalls *int) *Web {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/IWishlistService/GetWishlist/v1/":
			if *wishlist == "" {
				w.WriteHeader(500)
				return
			}
			w.Write([]byte(*wishlist))
		case "/IStoreBrowseService/GetItems/v1/":
			*itemCalls++
			var in struct {
				IDs []struct{ AppID int } `json:"ids"`
			}
			if json.Unmarshal([]byte(r.URL.Query().Get("input_json")), &in) != nil || len(in.IDs) == 0 || len(in.IDs) > storeBatch {
				w.WriteHeader(400)
				return
			}
			w.Write([]byte(storeJSON))
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(srv.Close)
	web := NewWeb()
	web.SteamAPI = srv.URL
	return web
}

func TestDeals(t *testing.T) {
	list, calls := `{"response":{}}`, 0
	m := &Module{web: fakeSteamWeb(t, &list, &calls)}
	ctx := context.Background()
	if d := m.refreshDeals(ctx, false); d.State != "no_account" {
		t.Fatalf("sans compte : %+v", d)
	}
	m.steam.SteamID = "76561198000000001"
	if d := m.refreshDeals(ctx, false); d.State != "empty" { // compte changé : relu tout de suite
		t.Fatalf("liste vide ou privée : %+v", d)
	}
	list = `{"response":{"items":[{"appid":1145350,"priority":1},{"appid":367520},{"appid":999}]}}`
	if d := m.refreshDeals(ctx, false); d.State != "empty" {
		t.Fatal("pas de nouvelle demande avant 30 min")
	}
	d := m.refreshDeals(ctx, true)
	if d.State != "ok" || d.Wishlist != 3 || len(d.Items) != 2 {
		t.Fatalf("promos : %+v", d)
	}
	if d.Items[0].AppID != 367520 || d.Items[0].FinalCents != 740 || d.Items[0].HeaderURL != HeaderURL(367520) {
		t.Fatalf("la plus forte promo d'abord : %+v", d.Items[0])
	}
	if h := d.Items[1]; h.FinalCents != 2249 || h.OriginalCents != 2999 || h.EndsAt == nil || h.EndsAt.Unix() != 1800000000 || h.HeaderURL != storeAssets+"steam/apps/1145350/abc/header.jpg?t=1" {
		t.Fatalf("Hades II : %+v", h)
	}
	list = ""
	if d := m.refreshDeals(ctx, true); d.State != "error" || len(d.Items) != 2 {
		t.Fatalf("en panne, les dernières promos restent : %+v", d)
	}
}

func TestEnrich(t *testing.T) {
	list, calls := "", 0
	st, err := OpenStore(filepath.Join(t.TempDir(), "gaming.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	m := &Module{web: fakeSteamWeb(t, &list, &calls), store: st}
	lib := []Game{{AppID: 1145350}, {AppID: 431960}, {AppID: 367520}, {AppID: 999}, {AppID: 5}, {AppID: -3}}
	got := m.enrich(context.Background(), lib)
	if got[0].TypicalMinutes != 30 || got[0].TypicalFrom != "genre" || got[0].NotAGame {
		t.Fatalf("roguelike : parties courtes : %+v", got[0])
	}
	if got[0].HeaderURL != storeAssets+"steam/apps/1145350/abc/header.jpg?t=1" {
		t.Fatalf("bannière : %s", got[0].HeaderURL)
	}
	if !got[1].NotAGame || got[2].NotAGame || got[2].TypicalMinutes != 0 {
		t.Fatalf("logiciel et jeu sans étiquette : %+v", got[1:3])
	}
	m.enrich(context.Background(), lib)
	if calls != 1 {
		t.Fatalf("étiquettes gardées en base, %d demandes au lieu d'une", calls)
	}
}

func TestStoreItemsBatches(t *testing.T) {
	list, calls := "", 0
	web := fakeSteamWeb(t, &list, &calls)
	if _, err := web.StoreItems(context.Background(), make([]int, 120)); err != nil || calls != 3 {
		t.Fatalf("120 jeux = 3 demandes, eu %d (%v)", calls, err)
	}
}

func TestTypicalMinutes(t *testing.T) {
	own := ownMinutes([]Session{{AppID: 1, Minutes: 40}, {AppID: 1, Minutes: 60}, {AppID: 1, Minutes: 300}, {AppID: 1, Minutes: 2}, {AppID: 2, Minutes: 90}})
	if own[1] != 60 || own[2] != 0 {
		t.Fatalf("médiane, et rien avec une seule partie : %v", own)
	}
	for want, tags := range map[int][]int{0: {19, 492}, 30: {1716, 1773, 122}, 90: {122, 1695}, 60: {122, 1716}} {
		if got := genreMinutes(tags); got != want {
			t.Errorf("%v : %d au lieu de %d", tags, got, want)
		}
	}
}
