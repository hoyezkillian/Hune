package shortcuts

// Le Stream Deck : Hune embarque un petit plugin pour le logiciel d'Elgato (dossier plugin/).
// Le plugin lit deck.json pour savoir où joindre Hune, relit l'état des actions chaque
// seconde pour le dessiner sur les touches, et prévient Hune quand on appuie.

import (
	"archive/zip"
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

//go:embed plugin
var pluginFiles embed.FS

const pluginDir = "com.khoyez.hune.sdPlugin"

// Status : où en est le Stream Deck, pour la page.
type Status struct {
	App       bool `json:"app"`       // logiciel Stream Deck installé sur ce PC
	Connected bool `json:"connected"` // le plugin parle à Hune en ce moment
	Outdated  bool `json:"outdated"`  // plugin plus ancien que celui de cette version de Hune
}

type deck struct {
	file, key string

	mu      sync.Mutex
	seen    time.Time
	version string
}

type deckConfig struct {
	URL string `json:"url"`
	Key string `json:"key"` // ne donne accès qu'aux deux routes ci-dessous, contrairement au jeton
}

func newDeck(file, url string) *deck {
	var c deckConfig
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	if len(c.Key) != 64 {
		raw := make([]byte, 32)
		_, _ = rand.Read(raw)
		c.Key = hex.EncodeToString(raw)
	}
	c.URL = url
	b, _ := json.Marshal(c)
	if err := safefile.Write(file, b, 0o600); err != nil {
		log.Printf("stream deck : %v", err)
	}
	return &deck{file: file, key: c.Key}
}

func pluginVersion() string {
	var man struct{ Version string }
	b, _ := pluginFiles.ReadFile("plugin/" + pluginDir + "/manifest.json")
	_ = json.Unmarshal(b, &man)
	return man.Version
}

func (d *deck) status() Status {
	d.mu.Lock()
	defer d.mu.Unlock()
	on := time.Since(d.seen) < 8*time.Second
	return Status{App: deckApp(), Connected: on, Outdated: on && d.version != pluginVersion()}
}

// pack écrit le plugin au format d'Elgato : un .zip qui contient son dossier.
func pack(path string) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()
	z := zip.NewWriter(f)
	sub, err := fs.Sub(pluginFiles, "plugin")
	if err != nil {
		return err
	}
	if err := z.AddFS(sub); err != nil {
		return err
	}
	if err := z.Close(); err != nil {
		return err
	}
	return f.Close()
}

// install ouvre le plugin comme un double-clic : le logiciel Stream Deck demande alors
// à l'utilisateur s'il veut l'installer.
func (d *deck) install() error {
	if !deckApp() {
		return errors.New("logiciel Stream Deck introuvable sur ce PC : installe-le depuis elgato.com, puis réessaie")
	}
	path := filepath.Join(filepath.Dir(d.file), "Hune.streamDeckPlugin")
	if err := pack(path); err != nil {
		log.Printf("stream deck : %v", err)
		return errors.New("impossible de préparer le plugin")
	}
	if err := openPlugin(path); err != nil {
		log.Printf("stream deck : %v", err)
		return errors.New("impossible d’ouvrir le logiciel Stream Deck")
	}
	return nil
}

// PublicRoutes : le plugin n'a pas le jeton de Hune, seulement la clé de deck.json. Elle passe
// dans un en-tête, qu'un site web ouvert dans le navigateur ne peut pas ajouter.
func (m *Module) PublicRoutes(add func(string, http.HandlerFunc)) {
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Hune-Deck")), []byte(m.deck.key)) != 1 {
				httpx.Error(w, http.StatusUnauthorized, "unauthorized")
				return
			}
			m.deck.mu.Lock()
			m.deck.seen, m.deck.version = time.Now(), r.Header.Get("X-Hune-Deck-Version")
			m.deck.mu.Unlock()
			h(w, r)
		}
	}
	add("GET /api/deck", guard(func(w http.ResponseWriter, r *http.Request) {
		list := m.actions(r.Context())
		m.mu.Lock()
		renamed := make(map[string]string, len(m.data.Renamed))
		for from, to := range m.data.Renamed {
			renamed[from] = to
		}
		m.mu.Unlock()
		httpx.JSON(w, map[string]any{"lang": i18n.Lang(), "actions": list, "renamed": renamed})
	}))
	add("POST /api/deck/press", guard(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Action string `json:"action"`
		}
		if !httpx.Decode(w, r, 2048, &in) {
			return
		}
		msg, err := m.press(r.Context(), in.Action)
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, map[string]string{"message": msg})
	}))
}
