// Package auth ajoute une connexion par mot de passe, pour ouvrir le dashboard
// depuis un autre appareil (serveur, téléphone via Tailscale…).
//
// Pourquoi : sur ton PC, la page servie par l'agent contient le jeton secret, ce qui
// est sans risque tant que l'agent n'écoute que sur 127.0.0.1. Dès qu'on y accède
// par le réseau, n'importe qui pourrait lire ce jeton. En « mode mot de passe »,
// la page ne contient plus aucun secret : il faut se connecter.
//
// Comment :
//   - le mot de passe n'est jamais stocké : seulement son empreinte bcrypt (auth.json, 0600) ;
//   - une connexion réussie crée une session : un identifiant aléatoire rangé dans un
//     cookie HttpOnly (illisible par JavaScript), SameSite=Strict (jamais envoyé par
//     un autre site), Secure en HTTPS, valable 12 h ;
//   - après 5 échecs en 15 min, l'adresse IP est bloquée jusqu'à la fin de la fenêtre,
//     et chaque échec part dans l'historique de sécurité (et sur Discord s'il est branché).
package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/hoyezkillian/hune/agent/internal/env"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const (
	cookieName  = "hune_session"
	sessionTTL  = 12 * time.Hour
	maxFailures = 5
	failWindow  = 15 * time.Minute
	// MinLength : longueur minimale du mot de passe.
	MinLength = 12
)

var (
	ErrInvalid    = errors.New("invalid password")
	ErrTooMany    = errors.New("too many attempts")
	ErrTooShort   = errors.New("password too short")
	ErrNotEnabled = errors.New("password login not enabled")
)

// Failure décrit un échec de connexion, pour l'historique de sécurité.
type Failure struct {
	IP     string
	Count  int  // échecs dans la fenêtre en cours
	Locked bool // l'adresse vient d'être bloquée
}

type file struct {
	PasswordHash string `json:"passwordHash"`
}

type attempts struct {
	count int
	first time.Time
}

// Store garde l'empreinte du mot de passe, les sessions ouvertes et les échecs récents.
type Store struct {
	mu         sync.Mutex
	hash       []byte
	sessions   map[string]time.Time // empreinte SHA-256 de l'identifiant → expiration
	fails      map[string]*attempts // IP → échecs
	trustProxy bool
	now        func() time.Time
	// OnFailure est appelé après chaque échec (optionnel).
	OnFailure func(Failure)
}

// Load lit auth.json (ou HUNE_PASSWORD_HASH). Sans mot de passe, Enabled() vaut false.
// trustProxy : lire l'IP du visiteur dans X-Forwarded-For (seulement derrière Caddy ou Tailscale).
func Load(path string, trustProxy bool) (*Store, error) {
	s := &Store{sessions: map[string]time.Time{}, fails: map[string]*attempts{}, trustProxy: trustProxy, now: time.Now}
	if h := strings.TrimSpace(env.Get("HUNE_PASSWORD_HASH")); h != "" {
		s.hash = []byte(h)
		return s, nil
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	var f file
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, err
	}
	s.hash = []byte(f.PasswordHash)
	return s, nil
}

// SetPassword enregistre l'empreinte d'un nouveau mot de passe dans path (lisible par toi seul).
func SetPassword(path, password string) error {
	if len([]rune(password)) < MinLength {
		return ErrTooShort
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), 12)
	if err != nil {
		return err
	}
	b, _ := json.MarshalIndent(file{PasswordHash: string(hash)}, "", "  ")
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	return safefile.Write(path, b, 0o600)
}

// Enabled : un mot de passe est défini, la page ne reçoit donc plus le jeton.
func (s *Store) Enabled() bool { return s != nil && len(s.hash) > 0 }

// Login vérifie le mot de passe et, s'il est bon, pose le cookie de session.
func (s *Store) Login(w http.ResponseWriter, r *http.Request, password string) error {
	if !s.Enabled() {
		return ErrNotEnabled
	}
	ip := s.clientIP(r)
	now := s.now()

	s.mu.Lock()
	a := s.fails[ip]
	if a != nil && now.Sub(a.first) > failWindow {
		delete(s.fails, ip)
		a = nil
	}
	if a != nil && a.count >= maxFailures {
		s.mu.Unlock()
		return ErrTooMany
	}
	// L'essai est compté avant la vérification (lente) : cent essais envoyés d'un coup ne
	// passent pas tous pendant qu'on vérifie le premier. Un bon mot de passe remet à zéro.
	if a == nil {
		a = &attempts{first: now}
		s.fails[ip] = a
	}
	a.count++
	f := Failure{IP: ip, Count: a.count, Locked: a.count == maxFailures}
	s.mu.Unlock()

	// bcrypt est volontairement lent (~0,2 s) : deviner le mot de passe par essais coûte cher.
	if bcrypt.CompareHashAndPassword(s.hash, []byte(password)) != nil {
		if s.OnFailure != nil {
			s.OnFailure(f)
		}
		return ErrInvalid
	}

	id := make([]byte, 32)
	if _, err := rand.Read(id); err != nil {
		return err
	}
	raw := hex.EncodeToString(id)
	s.mu.Lock()
	delete(s.fails, ip)
	for k, exp := range s.sessions { // ménage des sessions expirées
		if now.After(exp) {
			delete(s.sessions, k)
		}
	}
	s.sessions[digest(raw)] = now.Add(sessionTTL)
	s.mu.Unlock()

	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: raw, Path: "/", MaxAge: int(sessionTTL.Seconds()),
		HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: isHTTPS(r),
	})
	return nil
}

// Valid indique si la requête porte un cookie de session encore valable.
func (s *Store) Valid(r *http.Request) bool {
	if !s.Enabled() {
		return false
	}
	c, err := r.Cookie(cookieName)
	if err != nil || c.Value == "" {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	exp, ok := s.sessions[digest(c.Value)]
	return ok && s.now().Before(exp)
}

// Logout ferme la session et efface le cookie.
func (s *Store) Logout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		s.mu.Lock()
		delete(s.sessions, digest(c.Value))
		s.mu.Unlock()
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: isHTTPS(r)})
}

// On garde l'empreinte de l'identifiant, pas l'identifiant lui-même : même une fuite
// de la mémoire du programme ne donnerait pas de cookie utilisable.
func digest(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func (s *Store) clientIP(r *http.Request) string {
	if s.trustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			// la dernière adresse est celle ajoutée par notre proxy : la seule fiable
			parts := strings.Split(xff, ",")
			return strings.TrimSpace(parts[len(parts)-1])
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// isHTTPS : la connexion est chiffrée, directement ou via le proxy HTTPS (Caddy, Tailscale).
// Un X-Forwarded-Proto truqué ne ferait que rendre le cookie plus strict.
func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}
