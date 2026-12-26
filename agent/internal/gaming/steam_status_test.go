package gaming

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Steam répond 400 pour un jeu sans succès, et 403 pour un profil privé comme pour une mauvaise clé.
func TestAchievementsExplainSteamRefusals(t *testing.T) {
	answer, profile := 400, 200
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "GetPlayerSummaries") {
			w.WriteHeader(profile)
			_, _ = w.Write([]byte(`{"response":{"players":[{"personaname":"moi"}]}}`))
			return
		}
		w.WriteHeader(answer)
	}))
	defer srv.Close()
	w := &Web{HTTP: srv.Client(), SteamAPI: srv.URL}
	if list, err := w.Achievements(t.Context(), "k", "1", 10); err != nil || list == nil || len(list) != 0 {
		t.Fatalf("jeu sans succès : %v %v", list, err)
	}
	answer = 403
	if _, err := w.Achievements(t.Context(), "k", "1", 10); err == nil || !strings.Contains(err.Error(), "privés") {
		t.Fatalf("profil privé : %v", err)
	}
	profile = 403
	if _, err := w.Achievements(t.Context(), "k", "1", 10); err == nil || !strings.Contains(err.Error(), "clé refusée") {
		t.Fatalf("mauvaise clé : %v", err)
	}
}
