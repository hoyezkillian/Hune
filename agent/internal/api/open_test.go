package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExternalURL(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://www.youtube.com/results?search_query=malenia": true,
		"http://steamcommunity.com/app/1245620/guides/":        true,
		"file:///C:/Windows/System32/calc.exe":                 false,
		"ms-settings:":                                         false,
		"javascript:alert(1)":                                  false,
		"https://user:pass@example.com":                        false,
		"/relative":                                            false,
	} {
		if got := ExternalURL(raw); got != want {
			t.Errorf("ExternalURL(%q) = %v, attendu %v", raw, got, want)
		}
	}
}

func TestOpenURL(t *testing.T) {
	var opened []string
	h := NewHandler(fakeSource{}, Config{Token: "secret", OpenURL: func(u string) error { opened = append(opened, u); return nil }})
	do := func(remote, body string) int {
		req := httptest.NewRequest("POST", "/api/open", strings.NewReader(body))
		req.RemoteAddr = remote
		req.Header.Set("Authorization", "Bearer secret")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	if c := do("127.0.0.1:5000", `{"url":"https://youtube.com"}`); c != http.StatusNoContent {
		t.Fatalf("lien valide : %d", c)
	}
	if c := do("127.0.0.1:5000", `{"url":"file:///etc/passwd"}`); c != http.StatusBadRequest {
		t.Fatalf("file: accepté : %d", c)
	}
	if c := do("192.168.1.20:5000", `{"url":"https://youtube.com"}`); c != http.StatusForbidden {
		t.Fatalf("appel réseau accepté : %d", c)
	}
	if len(opened) != 1 {
		t.Fatalf("ouverts : %v", opened)
	}
}

func TestOpenIn(t *testing.T) {
	var opened []string
	h := NewHandler(fakeSource{}, Config{
		Token: "secret", OpenURL: func(string) error { t.Fatal("navigateur par défaut"); return nil },
		OpenIn:       func(b, u string) (bool, error) { opened = append(opened, b+" "+u); return b == "brave", nil },
		KnownBrowser: func(b string) bool { return b == "brave" || b == "opera" },
	})
	do := func(remote, body string) (int, string) {
		req := httptest.NewRequest("POST", "/api/open", strings.NewReader(body))
		req.RemoteAddr = remote
		req.Header.Set("Authorization", "Bearer secret")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code, strings.TrimSpace(rec.Body.String())
	}
	if c, b := do("127.0.0.1:5000", `{"url":"https://search.brave.com/search?q=a","browser":"brave"}`); c != http.StatusOK || b != `{"found":true}` {
		t.Fatalf("Brave : %d %s", c, b)
	}
	if c, b := do("127.0.0.1:5000", `{"url":"https://example.com","browser":"opera"}`); c != http.StatusOK || b != `{"found":false}` {
		t.Fatalf("Opera absent : %d %s", c, b)
	}
	if c, _ := do("127.0.0.1:5000", `{"url":"https://example.com","browser":"C:\\calc.exe"}`); c != http.StatusBadRequest {
		t.Fatalf("programme quelconque accepté : %d", c)
	}
	if c, _ := do("127.0.0.1:5000", `{"url":"file:///etc/passwd","browser":"brave"}`); c != http.StatusBadRequest {
		t.Fatalf("file: accepté : %d", c)
	}
	if c, _ := do("192.168.1.20:5000", `{"url":"https://example.com","browser":"brave"}`); c != http.StatusForbidden {
		t.Fatalf("appel réseau accepté : %d", c)
	}
	if len(opened) != 2 {
		t.Fatalf("ouverts : %v", opened)
	}
}
