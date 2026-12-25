package care

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Seules les pages de la liste s'ouvrent : jamais une adresse envoyée par la page.
func TestSettingsRefusesUnknownPages(t *testing.T) {
	mux := http.NewServeMux()
	(&Module{}).Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	for _, page := range []string{"", "ms-settings:printers", "calc.exe", "https://exemple.fr"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/care/settings", strings.NewReader(`{"page":"`+page+`"}`)))
		if w.Code != http.StatusBadRequest {
			t.Errorf("%q : %d", page, w.Code)
		}
	}
}
