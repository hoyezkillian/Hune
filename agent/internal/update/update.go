// Package update met Hune à jour depuis l'interface (bouton « Mettre à jour »).
//
// Pourquoi : sous Windows, l'agent tourne souvent en administrateur. Rien d'autre ne peut
// alors l'arrêter pour remplacer le .exe : c'est donc l'agent lui-même qui le fait.
//
// Comment :
//  1. GET /api/update demande à GitHub la dernière release et compare avec notre version.
//  2. POST /api/update télécharge le binaire de notre système, vérifie son empreinte SHA-256
//     (donnée par GitHub), renomme le .exe en cours en « .old » (Windows l'autorise même
//     s'il tourne), met le nouveau à sa place, puis le relance.
package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
)

const (
	latestURL = "https://api.github.com/repos/hoyezkillian/hune/releases/latest"
	maxSize   = 200 << 20 // 200 Mo : un binaire normal en fait ~20
)

// Info : ce que renvoie GET /api/update.
type Info struct {
	Current   string `json:"current"`
	Latest    string `json:"latest"`
	Available bool   `json:"available"`
	// Supported = false pour une version de développement (go run) : rien à remplacer.
	Supported bool   `json:"supported"`
	NotesURL  string `json:"notesUrl"`
	// News : ce qu'apporte Latest, à lire avant de mettre à jour.
	News  News   `json:"news"`
	Error string `json:"error"`
}

type release struct {
	TagName string `json:"tag_name"`
	HTMLURL string `json:"html_url"`
	Body    string `json:"body"`
	Assets  []struct {
		Name   string `json:"name"`
		URL    string `json:"browser_download_url"`
		Size   int64  `json:"size"`
		Digest string `json:"digest"` // "sha256:…"
	} `json:"assets"`
}

// Module : routes /api/update. Restart est appelé une fois le nouveau binaire en place.
type Module struct {
	Version string
	Restart func(exe string) error
	Client  *http.Client
	URL     string // pour les tests ; vide = GitHub

	mu      sync.Mutex
	checked time.Time
	last    release
	lastErr error
	busy    bool
}

// AssetName : nom du fichier publié pour ce système (voir scripts/build.sh).
func AssetName(goos, goarch string) string {
	n := "hune-" + goos + "-" + goarch
	if goos == "windows" {
		n += ".exe"
	}
	return n
}

// Newer dit si la version b (ex. v0.8.0) est plus récente que a (ex. v0.7.0).
func Newer(a, b string) bool {
	pa, pb := parse(a), parse(b)
	if pa == nil || pb == nil {
		return false
	}
	for i := range 3 {
		if pb[i] != pa[i] {
			return pb[i] > pa[i]
		}
	}
	return false
}

func parse(v string) []int {
	parts := strings.Split(strings.TrimPrefix(v, "v"), ".")
	if len(parts) != 3 {
		return nil
	}
	out := make([]int, 3)
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil {
			return nil
		}
		out[i] = n
	}
	return out
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/update", func(w http.ResponseWriter, r *http.Request) {
		// ?fresh=1 : bouton « Vérifier » de la page, sans attendre la relecture horaire
		httpx.JSON(w, m.check(r.Context(), r.URL.Query().Get("fresh") == "1"))
	})
	add("POST /api/update", func(w http.ResponseWriter, r *http.Request) {
		if err := m.Apply(r.Context()); err != nil {
			log.Printf("update: %v", err)
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusAccepted) // la page attend que l'agent revienne
	})
}

// Check interroge GitHub au plus une fois par heure.
func (m *Module) Check(ctx context.Context) Info { return m.check(ctx, false) }

func (m *Module) check(ctx context.Context, fresh bool) Info {
	info := Info{Current: m.Version, Supported: m.supported(), News: parseNews("")}
	if !info.Supported {
		return info
	}
	rel, err := m.latest(ctx, fresh)
	if err != nil {
		info.Error = "GitHub injoignable : " + err.Error()
		return info
	}
	info.Latest, info.NotesURL = rel.TagName, rel.HTMLURL
	info.Available = Newer(m.Version, rel.TagName)
	info.News = parseNews(rel.Body)
	return info
}

// supported : pas en version de développement (go run), ni sous systemd, où le binaire est
// en lecture seule et où la mise à jour passe par scripts/install-linux.sh.
func (m *Module) supported() bool {
	return parse(m.Version) != nil && os.Getenv("INVOCATION_ID") == ""
}

// CheckEvery : fréquence de vérification d'une nouvelle version sur GitHub.
const CheckEvery = 10 * time.Minute

func (m *Module) latest(ctx context.Context, fresh bool) (release, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	// GitHub limite les appels sans compte (60 par heure) : une lecture toutes les 10 min au plus,
	// et même « fresh », pas plus d'une par 30 s.
	if since := time.Since(m.checked); since < 30*time.Second || (!fresh && since < CheckEvery) {
		return m.last, m.lastErr
	}
	// Une page fermée en route ne doit pas passer pour une panne de GitHub pendant 10 min.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	m.checked = time.Now()
	m.last, m.lastErr = m.fetch(ctx)
	return m.last, m.lastErr
}

func (m *Module) client() *http.Client {
	if m.Client != nil {
		return m.Client
	}
	return &http.Client{Timeout: 5 * time.Minute}
}

func (m *Module) fetch(ctx context.Context) (release, error) {
	url := m.URL
	if url == "" {
		url = latestURL
	}
	var rel release
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return rel, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	res, err := m.client().Do(req)
	if err != nil {
		return rel, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return rel, fmt.Errorf("GitHub a répondu %d", res.StatusCode)
	}
	err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&rel)
	return rel, err
}

// Apply télécharge la nouvelle version, la met à la place du .exe actuel et relance.
// Une fois lancée, elle va au bout même si la page est fermée.
func (m *Module) Apply(ctx context.Context) error {
	ctx = context.WithoutCancel(ctx)
	m.mu.Lock()
	if m.busy {
		m.mu.Unlock()
		return errors.New("mise à jour déjà en cours")
	}
	m.busy = true
	m.mu.Unlock()
	defer func() { m.mu.Lock(); m.busy = false; m.mu.Unlock() }()

	if !m.supported() {
		return errors.New("mise à jour automatique indisponible ici")
	}
	rel, err := m.latest(ctx, true)
	if err != nil {
		return err
	}
	if !Newer(m.Version, rel.TagName) {
		return errors.New("déjà à jour")
	}
	name := AssetName(runtime.GOOS, runtime.GOARCH)
	i := -1
	for j, a := range rel.Assets {
		if a.Name == name {
			i = j
		}
	}
	if i < 0 {
		return fmt.Errorf("pas de fichier %s dans la release %s", name, rel.TagName)
	}
	a := rel.Assets[i]
	if a.Size > maxSize {
		return errors.New("fichier trop gros")
	}

	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if err := download(ctx, m.client(), a.URL, a.Digest, exe+".new"); err != nil {
		_ = os.Remove(exe + ".new")
		return err
	}
	if err := Swap(exe); err != nil {
		return err
	}
	return m.Restart(exe)
}

// download écrit le fichier dans dst et vérifie son empreinte si GitHub la donne.
func download(ctx context.Context, c *http.Client, url, digest, dst string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	res, err := c.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("téléchargement : code %d", res.StatusCode)
	}
	f, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, maxSize+1))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	if n == 0 || n > maxSize {
		return errors.New("fichier téléchargé invalide")
	}
	// shortcut: sans empreinte publiée par GitHub, on fait confiance au HTTPS ; à signer un jour.
	if want, ok := strings.CutPrefix(digest, "sha256:"); ok && !strings.EqualFold(want, hex.EncodeToString(h.Sum(nil))) {
		return errors.New("empreinte SHA-256 différente : fichier corrompu, mise à jour annulée")
	}
	return nil
}

// Swap remplace exe par exe.new et garde l'ancien en exe.old (retour en arrière en cas d'erreur).
func Swap(exe string) error {
	_ = os.Remove(exe + ".old")
	if err := os.Rename(exe, exe+".old"); err != nil {
		return err
	}
	if err := os.Rename(exe+".new", exe); err != nil {
		_ = os.Rename(exe+".old", exe)
		return err
	}
	return nil
}

// Cleanup supprime l'ancienne version laissée par une mise à jour précédente.
func Cleanup() {
	if exe, err := os.Executable(); err == nil {
		_ = os.Remove(exe + ".old")
	}
}
