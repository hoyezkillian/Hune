// Package scam complète le vérificateur d'arnaque de l'interface (web/src/modules/security/scam.ts)
// avec ce que seule une vérification en ligne peut dire d'un lien : où mène un lien raccourci,
// depuis quand le site existe, et s'il est déjà connu comme dangereux.
//
// Le site douteux n'est JAMAIS contacté (l'escroc saurait que le lien a été ouvert) :
// on n'interroge que le service de raccourcissement, un annuaire de noms de domaine (RDAP)
// et le DNS filtrant de Cloudflare, avec le nom du site seulement. Le message collé reste dans la page.
package scam

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"golang.org/x/net/publicsuffix"
)

const (
	maxLinks = 5
	maxHops  = 4 // un lien raccourci peut en cacher un autre
	maxBody  = 1 << 20
)

// shorteners : les seuls sites que l'agent ouvre, pour lire l'adresse vers laquelle ils renvoient.
// Liste à garder identique à `shorteners` dans scam.ts.
var shorteners = map[string]bool{
	"bit.ly": true, "tinyurl.com": true, "t.co": true, "is.gd": true, "v.gd": true, "ow.ly": true,
	"cutt.ly": true, "rebrand.ly": true, "rb.gy": true, "shorturl.at": true, "t.ly": true, "s.id": true,
	"buff.ly": true, "urlz.fr": true, "lc.cx": true, "tiny.cc": true, "goo.gl": true, "bl.ink": true,
	"shorturl.asia": true, "qrco.de": true, "did.li": true, "urlr.me": true,
}

// Facts : ce qu'on a appris d'un lien. Un champ vide veut dire « on ne sait pas », jamais « c'est bon ».
type Facts struct {
	URL     string     `json:"url"`
	Final   string     `json:"final"`   // vraie destination d'un lien raccourci, sinon ""
	Domain  string     `json:"domain"`  // nom enregistré (ex. exemple.fr)
	Created *time.Time `json:"created"` // date de création du nom de domaine
	Blocked bool       `json:"blocked"` // classé dangereux par Cloudflare
	Missing bool       `json:"missing"` // le site n'existe pas (ou plus)
	Checked bool       `json:"checked"` // au moins une vérification en ligne a répondu
}

type Module struct {
	client  *http.Client
	short   *http.Client // ne suit pas les redirections : on veut lire l'adresse, pas y aller
	dnsURL  string
	rdapURL string
	ai      LocalAI
}

// New crée le module. ai peut être nil : pas de relecture par l'IA.
func New(ai LocalAI) *Module {
	return &Module{
		ai:     ai,
		client: &http.Client{Timeout: 8 * time.Second},
		short: &http.Client{Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		}},
		dnsURL:  "https://security.cloudflare-dns.com/dns-query",
		rdapURL: "https://rdap.org/domain/",
	}
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("POST /api/scam/links", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			URLs []string `json:"urls"`
		}
		if !httpx.Decode(w, r, 32<<10, &in) {
			return
		}
		if len(in.URLs) > maxLinks {
			in.URLs = in.URLs[:maxLinks]
		}
		out := make([]Facts, len(in.URLs))
		var wg sync.WaitGroup
		for i, u := range in.URLs {
			wg.Go(func() { out[i] = m.Check(r.Context(), u) })
		}
		wg.Wait()
		httpx.JSON(w, out)
	})
	add("POST /api/scam/read", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Text string `json:"text"`
		}
		if !httpx.Decode(w, r, 64<<10, &in) {
			return
		}
		httpx.JSON(w, m.read(r.Context(), in.Text))
	})
}

// Check rassemble les faits connus sur un lien.
func (m *Module) Check(ctx context.Context, raw string) Facts {
	f := Facts{URL: raw}
	u, err := parse(raw)
	if err != nil {
		return f
	}
	if shorteners[host(u)] {
		final, err := m.expand(ctx, u)
		if err != nil {
			return f // destination inconnue : l'âge de bit.ly n'apprendrait rien
		}
		f.Final, f.Checked = final.String(), true
		u = final
	}
	h := host(u)
	if net.ParseIP(h) != nil {
		return f
	}
	domain, err := publicsuffix.EffectiveTLDPlusOne(h)
	if err != nil {
		return f
	}
	f.Domain = domain

	var wg sync.WaitGroup
	var dnsOK, rdapOK bool
	wg.Go(func() { f.Blocked, f.Missing, dnsOK = m.dns(ctx, h) })
	wg.Go(func() { f.Created, rdapOK = m.created(ctx, domain) })
	wg.Wait()
	f.Checked = f.Checked || dnsOK || rdapOK
	return f
}

func parse(raw string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil {
		return nil, err
	}
	if (u.Scheme != "http" && u.Scheme != "https") || !strings.Contains(u.Hostname(), ".") {
		return nil, errors.New("lien invalide")
	}
	return u, nil
}

func host(u *url.URL) string {
	return strings.TrimPrefix(strings.TrimSuffix(strings.ToLower(u.Hostname()), "."), "www.")
}

// expand suit les raccourcisseurs, et s'arrête à la première adresse qui n'en est pas un, sans l'ouvrir.
func (m *Module) expand(ctx context.Context, u *url.URL) (*url.URL, error) {
	for range maxHops {
		if !shorteners[host(u)] {
			return u, nil
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
		if err != nil {
			return nil, err
		}
		res, err := m.short.Do(req)
		if err != nil {
			return nil, err
		}
		res.Body.Close()
		loc, err := res.Location()
		if err != nil {
			return nil, err // page d'attente ou lien supprimé
		}
		if u, err = parse(loc.String()); err != nil {
			return nil, err
		}
	}
	if shorteners[host(u)] {
		return nil, errors.New("trop de liens raccourcis à la suite")
	}
	return u, nil
}

func (m *Module) getJSON(ctx context.Context, address, accept string, v any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", accept)
	res, err := m.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return errors.New(res.Status)
	}
	return json.NewDecoder(io.LimitReader(res.Body, maxBody)).Decode(v)
}

// dns interroge le résolveur « sécurité » de Cloudflare (1.1.1.2) : il répond 0.0.0.0
// pour les sites malveillants ou de hameçonnage qu'il connaît.
func (m *Module) dns(ctx context.Context, h string) (blocked, missing, ok bool) {
	var r struct {
		Status int
		Answer []struct {
			Type int    `json:"type"`
			Data string `json:"data"`
		}
	}
	q := url.Values{"name": {h}, "type": {"A"}}
	if err := m.getJSON(ctx, m.dnsURL+"?"+q.Encode(), "application/dns-json", &r); err != nil {
		return false, false, false
	}
	for _, a := range r.Answer {
		if a.Type == 1 && a.Data == "0.0.0.0" {
			return true, false, true
		}
	}
	const nxdomain = 3 // code DNS « ce nom n'existe pas »
	return false, r.Status == nxdomain, r.Status == 0 || r.Status == nxdomain
}

// created lit la date d'enregistrement du domaine (RDAP, le successeur de WHOIS).
// Certaines extensions ne la publient pas : ok = false.
func (m *Module) created(ctx context.Context, domain string) (*time.Time, bool) {
	var r struct {
		Events []struct {
			Action string `json:"eventAction"`
			Date   string `json:"eventDate"`
		} `json:"events"`
	}
	if err := m.getJSON(ctx, m.rdapURL+url.PathEscape(domain), "application/rdap+json", &r); err != nil {
		return nil, false
	}
	for _, e := range r.Events {
		if e.Action != "registration" {
			continue
		}
		if t, err := time.Parse(time.RFC3339, e.Date); err == nil {
			return &t, true
		}
	}
	return nil, false
}
