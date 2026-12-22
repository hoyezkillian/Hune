package scam

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

// fakeWeb répond à la place d'Internet et note chaque site contacté.
type fakeWeb struct {
	hosts   []string
	answers map[string]func() *http.Response // clé : hôte + chemin
}

func (f *fakeWeb) RoundTrip(r *http.Request) (*http.Response, error) {
	f.hosts = append(f.hosts, r.URL.Host)
	if a, ok := f.answers[r.URL.Host+r.URL.Path+"?"+r.URL.Query().Get("name")]; ok {
		res := a()
		res.Request = r
		return res, nil
	}
	return &http.Response{StatusCode: 404, Header: http.Header{}, Body: io.NopCloser(strings.NewReader("")), Request: r}, nil
}

func body(s string) func() *http.Response {
	return func() *http.Response {
		return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(s))}
	}
}

func redirect(to string) func() *http.Response {
	return func() *http.Response {
		return &http.Response{StatusCode: 301, Header: http.Header{"Location": {to}}, Body: io.NopCloser(strings.NewReader(""))}
	}
}

func newTest(answers map[string]func() *http.Response) (*Module, *fakeWeb) {
	web := &fakeWeb{answers: answers}
	m := New()
	m.client.Transport, m.short.Transport = web, web
	return m, web
}

func TestCheckExpandsShortLinkWithoutVisitingTheTarget(t *testing.T) {
	m, web := newTest(map[string]func() *http.Response{
		"bit.ly/abc?":    redirect("https://tinyurl.com/x"),
		"tinyurl.com/x?": redirect("https://suivi.colis-fr.top/pay?id=9"),
		"security.cloudflare-dns.com/dns-query?suivi.colis-fr.top": body(`{"Status":0,"Answer":[{"type":1,"data":"0.0.0.0"}]}`),
		"rdap.org/domain/colis-fr.top?":                            body(`{"events":[{"eventAction":"last changed","eventDate":"2026-12-21T00:00:00Z"},{"eventAction":"registration","eventDate":"2026-12-20T08:00:00Z"}]}`),
	})
	f := m.Check(context.Background(), "https://bit.ly/abc")
	if f.Final != "https://suivi.colis-fr.top/pay?id=9" || f.Domain != "colis-fr.top" || !f.Blocked || !f.Checked {
		t.Fatalf("facts = %+v", f)
	}
	if f.Created == nil || f.Created.Day() != 20 {
		t.Fatalf("created = %v", f.Created)
	}
	for _, h := range web.hosts {
		if strings.HasSuffix(h, "colis-fr.top") {
			t.Fatal("the suspicious site must never be contacted")
		}
	}
}

func TestCheckMissingSiteAndUnknownAge(t *testing.T) {
	m, _ := newTest(map[string]func() *http.Response{
		"security.cloudflare-dns.com/dns-query?nope.example.co.uk": body(`{"Status":3}`),
	})
	f := m.Check(context.Background(), "http://nope.example.co.uk/")
	if !f.Missing || f.Blocked || f.Created != nil || f.Domain != "example.co.uk" || !f.Checked {
		t.Fatalf("facts = %+v", f)
	}
}

func TestCheckOfflineSaysNothing(t *testing.T) {
	m, _ := newTest(nil)
	if f := m.Check(context.Background(), "https://example.com"); f.Checked || f.Blocked || f.Missing {
		t.Fatalf("an unanswered check must not look like a result: %+v", f)
	}
}

func TestCheckIgnoresLocalAndInvalidLinks(t *testing.T) {
	m, web := newTest(nil)
	for _, u := range []string{"http://localhost:8484/api", "http://192.168.1.1/", "file:///etc/passwd", "javascript:alert(1)", "::"} {
		m.Check(context.Background(), u)
	}
	if len(web.hosts) != 0 {
		t.Fatalf("no request expected, got %v", web.hosts)
	}
}
