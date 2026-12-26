// Package api expose les mesures de l'agent en JSON, protégées par un jeton.
package api

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/auth"
	"github.com/hoyezkillian/hune/agent/internal/elevate"
	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/system"
)

// SecuritySource fournit le rapport de sécurité (connexions, antivirus, journal…).
type SecuritySource interface {
	Report() security.Report
}

// Source est ce dont l'API a besoin pour répondre. Le Collector la satisfait,
// et les tests peuvent fournir une fausse source sans toucher au vrai système.
// HistorySource : événements gardés en base (package history).
type HistorySource interface {
	List(ctx context.Context, machineID string, since time.Time, limit int) ([]security.Event, error)
}

// AlertSettings : réglages des alertes (package alerts).
type AlertSettings interface {
	Public() alerts.Public
	Update(alerts.Change) error
	Test(ctx context.Context) error
	Phone() (alerts.PhoneLink, error)
	TestPhone(ctx context.Context) error
}

type Source interface {
	Machine() system.Machine
	Metrics() system.Metrics
	Hardware() system.Hardware
}

// ServerSource : le serveur relié (package server). false : aucun, ou pas de mesure.
type ServerSource interface {
	Machine() (system.Machine, bool)
	Metrics() (system.Metrics, bool)
}

type Config struct {
	Token          string         // jeton secret attendu dans l'en-tête Authorization
	AllowedOrigins []string       // sites web autorisés à appeler l'API depuis un navigateur (CORS)
	AllowedHosts   []string       // noms d'hôte acceptés (protection DNS rebinding) ; vide = tous
	UI             http.Handler   // interface embarquée, servie sur "/" (optionnel)
	Launcher       http.Handler   // fenêtre de choix, servie sur "/launcher" (optionnel)
	Security       SecuritySource // module HUNE Security (optionnel)
	// Launch ouvre le dashboard en mode "app" ou "web" (optionnel, appelé par la fenêtre de choix),
	// ou "show" : la fenêtre déjà ouverte s'il y en a une
	Launch func(mode string) error
	// OpenURL ouvre un lien externe dans le navigateur par défaut du PC (POST /api/open).
	// Optionnel : absent en mode mot de passe, où la page peut être sur un autre appareil.
	OpenURL func(url string) error
	// OpenIn fait de même dans un navigateur nommé (« cherche … sur Brave »). false : il n'est pas
	// installé, le navigateur par défaut a pris le relais. KnownBrowser dit quels noms sont acceptés.
	OpenIn       func(browser, url string) (bool, error)
	KnownBrowser func(name string) bool
	History      HistorySource // historique SQLite (optionnel)
	Alerts       AlertSettings // réglages des alertes Discord (optionnel)
	Server       ServerSource  // serveur affiché à côté de ce PC (optionnel)
	// Elevate relance l'agent en administrateur (POST /api/elevate). Optionnel.
	Elevate func() error
	// Modules : HUNE Network, Twitch, Gaming… Chacun déclare ses routes dans son
	// propre package ; elles sont toutes protégées par le jeton.
	Modules []Module
	// Watch enveloppe chaque route des modules, pour compter les actions réussies (package savings). Optionnel.
	Watch func(pattern string, h http.HandlerFunc) http.HandlerFunc
	// Auth : connexion par mot de passe (package auth), pour un accès par le réseau.
	// Si elle est active, une session valable remplace le jeton. Optionnel.
	Auth Auth
}

// Auth : connexion par mot de passe et sessions (package auth).
type Auth interface {
	Enabled() bool
	Valid(r *http.Request) bool
	Login(w http.ResponseWriter, r *http.Request, password string) error
	Logout(w http.ResponseWriter, r *http.Request)
}

// Module : un module de l'outil qui ajoute ses propres routes à l'API.
// add enregistre une route (ex. "GET /api/twitch") derrière la vérification du jeton.
type Module interface {
	Routes(add func(pattern string, h http.HandlerFunc))
}

// PublicModule : routes servies SANS le jeton (ex. retour de connexion Twitch, qui
// arrive par une simple navigation). Chaque route doit se protéger elle-même.
type PublicModule interface {
	PublicRoutes(add func(pattern string, h http.HandlerFunc))
}

// NewHandler construit le routeur HTTP de l'agent.
func NewHandler(src Source, cfg Config) http.Handler {
	mux := http.NewServeMux()
	guard := func(h http.HandlerFunc) http.Handler { return requireAuth(cfg.Token, cfg.Auth, h) }

	if cfg.Auth != nil && cfg.Auth.Enabled() {
		// Connexion : publique par nature, protégée par le blocage après 5 échecs.
		mux.HandleFunc("POST /api/login", func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				Password string `json:"password"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&body); err != nil {
				http.Error(w, `{"error":"invalid json"}`, http.StatusBadRequest)
				return
			}
			switch err := cfg.Auth.Login(w, r, body.Password); {
			case err == nil:
				w.WriteHeader(http.StatusNoContent)
			case errors.Is(err, auth.ErrTooMany):
				httpx.Error(w, http.StatusTooManyRequests, "Trop d’essais : réessaie dans 15 minutes.")
			case errors.Is(err, auth.ErrInvalid):
				httpx.Error(w, http.StatusUnauthorized, "Mot de passe incorrect.")
			default:
				log.Printf("login: %v", err)
				http.Error(w, `{"error":"login failed"}`, http.StatusInternalServerError)
			}
		})
		mux.HandleFunc("POST /api/logout", func(w http.ResponseWriter, r *http.Request) {
			cfg.Auth.Logout(w, r)
			w.WriteHeader(http.StatusNoContent)
		})
		// La page demande si elle est connectée (sans rien révéler d'autre).
		mux.HandleFunc("GET /api/session", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			writeJSON(w, map[string]bool{"authenticated": cfg.Auth.Valid(r)})
		})
	}

	// Route publique : permet de vérifier que l'agent tourne.
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]string{"status": "ok"})
	})

	// Routes protégées par le jeton.
	mux.Handle("GET /api/machines", guard(func(w http.ResponseWriter, r *http.Request) {
		out := []system.Machine{src.Machine()} // ce PC toujours en premier
		if cfg.Server != nil {
			if mc, ok := cfg.Server.Machine(); ok {
				out = append(out, mc)
			}
		}
		writeJSON(w, out)
	}))
	mux.Handle("GET /api/metrics", guard(func(w http.ResponseWriter, r *http.Request) {
		m := src.Metrics()
		out := map[string]system.Metrics{m.MachineID: m}
		if cfg.Server != nil {
			if sm, ok := cfg.Server.Metrics(); ok {
				out[sm.MachineID] = sm
			}
		}
		writeJSON(w, out)
	}))

	mux.Handle("GET /api/hardware", guard(func(w http.ResponseWriter, r *http.Request) {
		hw := src.Hardware()
		writeJSON(w, map[string]system.Hardware{hw.MachineID: hw})
	}))

	if cfg.Security != nil {
		mux.Handle("GET /api/security", guard(func(w http.ResponseWriter, r *http.Request) {
			rep := cfg.Security.Report()
			writeJSON(w, map[string]security.Report{rep.MachineID: rep})
		}))
	}

	if cfg.History != nil && cfg.Security != nil {
		mux.Handle("GET /api/history", guard(func(w http.ResponseWriter, r *http.Request) {
			days, err := strconv.Atoi(r.URL.Query().Get("days"))
			if err != nil || days < 1 || days > 90 {
				days = 7
			}
			id := cfg.Security.Report().MachineID
			events, err := cfg.History.List(r.Context(), id, time.Now().Add(-time.Duration(days)*24*time.Hour), 1000)
			if err != nil {
				log.Printf("history: %v", err)
				http.Error(w, `{"error":"history unavailable"}`, http.StatusInternalServerError)
				return
			}
			writeJSON(w, map[string][]security.Event{id: events})
		}))
	}

	if cfg.Alerts != nil {
		mux.Handle("GET /api/settings/alerts", guard(func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, cfg.Alerts.Public())
		}))
		mux.Handle("PUT /api/settings/alerts", guard(func(w http.ResponseWriter, r *http.Request) {
			var body alerts.Change
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
				http.Error(w, `{"error":"invalid json"}`, http.StatusBadRequest)
				return
			}
			if body.DiscordWebhook != nil && cfg.Alerts.Public().FromEnv {
				http.Error(w, `{"error":"webhook is set by HUNE_DISCORD_WEBHOOK"}`, http.StatusConflict)
				return
			}
			if err := cfg.Alerts.Update(body); err != nil {
				if errors.Is(err, alerts.ErrInvalidWebhook) {
					http.Error(w, `{"error":"invalid webhook"}`, http.StatusBadRequest)
					return
				}
				http.Error(w, `{"error":"invalid settings"}`, http.StatusBadRequest)
				return
			}
			writeJSON(w, cfg.Alerts.Public())
		}))
		// Le code secret du téléphone : demandé seulement quand on affiche le QR code.
		mux.Handle("GET /api/settings/alerts/phone", guard(func(w http.ResponseWriter, r *http.Request) {
			link, err := cfg.Alerts.Phone()
			if err != nil {
				http.Error(w, `{"error":"phone not configured"}`, http.StatusNotFound)
				return
			}
			writeJSON(w, link)
		}))
		test := func(send func(context.Context) error) http.HandlerFunc {
			return func(w http.ResponseWriter, r *http.Request) {
				if err := send(r.Context()); err != nil {
					httpx.Error(w, http.StatusBadGateway, err.Error())
					return
				}
				w.WriteHeader(http.StatusNoContent)
			}
		}
		mux.Handle("POST /api/settings/alerts/test", guard(test(cfg.Alerts.Test)))
		mux.Handle("POST /api/settings/alerts/phone/test", guard(test(cfg.Alerts.TestPhone)))
	}

	for _, m := range cfg.Modules {
		m.Routes(func(pattern string, h http.HandlerFunc) {
			if cfg.Watch != nil {
				h = cfg.Watch(pattern, h)
			}
			mux.Handle(pattern, guard(h))
		})
		if p, ok := m.(PublicModule); ok {
			p.PublicRoutes(func(pattern string, h http.HandlerFunc) { mux.HandleFunc(pattern, h) })
		}
	}

	if cfg.UI != nil {
		mux.Handle("GET /", cfg.UI)
	}
	if cfg.Launcher != nil {
		mux.Handle("GET /launcher", cfg.Launcher)
	}
	if cfg.Launch != nil {
		mux.Handle("POST /api/launch", guard(func(w http.ResponseWriter, r *http.Request) {
			mode := r.URL.Query().Get("mode")
			if mode != "app" && mode != "web" && mode != "show" {
				http.Error(w, `{"error":"mode must be app, web or show"}`, http.StatusBadRequest)
				return
			}
			if err := cfg.Launch(mode); err != nil {
				http.Error(w, `{"error":"launch failed"}`, http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		}))
	}

	if cfg.OpenURL != nil {
		// La fenêtre « Application » (Edge --app) ouvrirait les liens dans Edge : la page
		// demande à l'agent de les passer au navigateur par défaut. Seulement depuis ce PC.
		mux.Handle("POST /api/open", guard(func(w http.ResponseWriter, r *http.Request) {
			var in struct {
				URL     string `json:"url"`
				Browser string `json:"browser"` // facultatif
			}
			r.Body = http.MaxBytesReader(w, r.Body, 4096)
			if err := json.NewDecoder(r.Body).Decode(&in); err != nil || !ExternalURL(in.URL) {
				http.Error(w, `{"error":"http(s) link expected"}`, http.StatusBadRequest)
				return
			}
			if !isLoopback(r.RemoteAddr) {
				http.Error(w, `{"error":"only from this computer"}`, http.StatusForbidden)
				return
			}
			if in.Browser != "" {
				if cfg.OpenIn == nil || !cfg.KnownBrowser(in.Browser) {
					http.Error(w, `{"error":"unknown browser"}`, http.StatusBadRequest)
					return
				}
				found, err := cfg.OpenIn(in.Browser, in.URL)
				if err != nil {
					http.Error(w, `{"error":"open failed"}`, http.StatusInternalServerError)
					return
				}
				writeJSON(w, map[string]bool{"found": found})
				return
			}
			if err := cfg.OpenURL(in.URL); err != nil {
				http.Error(w, `{"error":"open failed"}`, http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		}))
	}

	if cfg.Elevate != nil {
		mux.Handle("POST /api/elevate", guard(func(w http.ResponseWriter, r *http.Request) {
			switch err := cfg.Elevate(); {
			case err == nil:
				w.WriteHeader(http.StatusAccepted) // accepté : l'agent va redémarrer
			case errors.Is(err, elevate.ErrCancelled):
				http.Error(w, `{"error":"cancelled"}`, http.StatusConflict)
			case errors.Is(err, elevate.ErrUnsupported):
				http.Error(w, `{"error":"unsupported"}`, http.StatusNotImplemented)
			default:
				log.Printf("elevate: %v", err)
				http.Error(w, `{"error":"elevate failed"}`, http.StatusInternalServerError)
			}
		}))
	}

	return checkHost(cfg.AllowedHosts, cors(cfg.AllowedOrigins, mux))
}

// checkHost refuse les requêtes dont l'en-tête Host n'est pas attendu.
// Ça bloque l'attaque "DNS rebinding" : un site piégé dont le nom pointe soudain vers
// 127.0.0.1 pourrait sinon lire la page (et donc le jeton) comme s'il était l'agent.
func checkHost(allowed []string, next http.Handler) http.Handler {
	if len(allowed) == 0 {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		if !slices.Contains(allowed, strings.ToLower(host)) {
			http.Error(w, "host not allowed", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// requireAuth laisse passer la requête si elle porte le bon jeton
// ("Authorization: Bearer <jeton>") ou, en mode mot de passe, une session valable.
// Sinon : 401.
func requireAuth(token string, sessions Auth, next http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		// ConstantTimeCompare : la comparaison prend le même temps que le jeton soit
		// presque bon ou complètement faux, ce qui empêche de le deviner caractère par caractère.
		if ok && token != "" && subtle.ConstantTimeCompare([]byte(got), []byte(token)) == 1 {
			next(w, r)
			return
		}
		// Session par cookie. Pour une écriture, on exige en plus l'en-tête X-Hune :
		// un autre site ne peut pas l'ajouter sans l'accord de notre CORS (protection CSRF).
		if sessions != nil && sessions.Valid(r) && (r.Method == http.MethodGet || r.Header.Get("X-Hune") == "1") {
			next(w, r)
			return
		}
		w.Header().Set("WWW-Authenticate", "Bearer")
		http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
	})
}

// cors autorise seulement les origines listées. Sans ça, n'importe quel site ouvert
// dans ton navigateur pourrait essayer d'interroger l'agent.
func cors(allowed []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && slices.Contains(allowed, origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Hune")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions { // requête de vérification envoyée par le navigateur
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, v any) { httpx.JSON(w, v) }

// ExternalURL : un lien web absolu (http ou https, avec un hôte), rien d'autre. Évite qu'un
// appel à /api/open lance un fichier local ou un protocole comme ms-settings: ou file:.
func ExternalURL(raw string) bool {
	if len(raw) > 2048 {
		return false
	}
	u, err := url.Parse(raw)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && u.User == nil
}

func isLoopback(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
