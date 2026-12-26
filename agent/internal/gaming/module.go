// Package gaming : module « HUNE Gaming ». Bibliothèque Steam et temps de jeu
// (lus sur le disque, plus l'API Steam si une clé est réglée), succès, objectifs,
// builds et notes, recherche de tutos (YouTube, guides Steam) et tutos générés
// par l'IA que l'utilisateur branche lui-même.
package gaming

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Settings : gaming.json, lisible par toi seul. Les clés ne repartent jamais vers la page.
type Settings struct {
	SteamAPIKey   string     `json:"steamApiKey"`
	SteamID       string     `json:"steamId"` // vide = dernier compte connecté sur ce PC
	YouTubeAPIKey string     `json:"youtubeApiKey"`
	AI            AISettings `json:"ai"`
}

// PublicSettings : ce que la page a le droit de voir.
type PublicSettings struct {
	SteamKey    bool             `json:"steamKey"`
	SteamID     string           `json:"steamId"`
	YouTubeKey  bool             `json:"youtubeKey"`
	AIKind      string           `json:"aiKind"`
	AIBaseURL   string           `json:"aiBaseUrl"`
	AIModel     string           `json:"aiModel"`
	AIKeySet    bool             `json:"aiKeySet"`
	AIReady     bool             `json:"aiReady"`
	AIModelUsed string           `json:"aiModelUsed"` // modèle réellement utilisé (en automatique : celui d'Ollama)
	Ollama      OllamaStatus     `json:"ollama"`
	ClaudeCode  ClaudeCodeStatus `json:"claudeCode"`
}

type Stats struct {
	Games          int     `json:"games"`
	Installed      int     `json:"installed"`
	TotalHours     float64 `json:"totalHours"`
	Hours2Weeks    float64 `json:"hours2Weeks"`
	PlayedThisYear int     `json:"playedThisYear"`
}

type SteamInfo struct {
	Found   bool        `json:"found"`
	Path    string      `json:"path"`
	Users   []SteamUser `json:"users"`
	SteamID string      `json:"steamId"` // compte affiché
	Profile *Profile    `json:"profile"`
	Source  string      `json:"source"` // "api" (bibliothèque complète) ou "local" (ce PC)
}

// Overview : GET /api/gaming.
type Overview struct {
	Steam     SteamInfo      `json:"steam"`
	Settings  PublicSettings `json:"settings"`
	Library   []Game         `json:"library"`
	Stats     Stats          `json:"stats"`
	Goals     []Goal         `json:"goals"`
	Notes     []Note         `json:"notes"`
	Tutorials []Tutorial     `json:"tutorials"`
	// Sessions de jeu détectées (30 derniers jours), partie en cours en tête
	Sessions     []Session    `json:"sessions"`
	Current      *Session     `json:"current"`
	SessionStats SessionStats `json:"sessionStats"`
	FPS          FPSStatus    `json:"fps"`
	Error        string       `json:"error"`
	UpdatedAt    *time.Time   `json:"updatedAt"`
}

type Module struct {
	path  string
	store *Store
	web   *Web

	mu         sync.Mutex
	s          Settings
	steam      SteamInfo
	library    []Game
	lastErr    string
	updated    *time.Time
	wake       chan struct{}
	current    *Session    // partie en cours (sessions.go)
	fps        *fpsMonitor // FPS des parties (fps.go)
	gpuNow     gpuNow      // carte graphique, en direct (now.go)
	ollama     *ollama
	claudeCode claudeCode // Claude Code de ce PC (claudecode.go)
	deals      Deals      // promos de la liste de souhaits (tonight.go)
	dealsMu    sync.Mutex
}

func New(settingsPath, dbPath string) (*Module, error) {
	m := &Module{path: settingsPath, web: NewWeb(), wake: make(chan struct{}, 1), fps: newFPSMonitor(filepath.Join(filepath.Dir(settingsPath), "tools")), ollama: newOllama()}
	if b, err := os.ReadFile(settingsPath); err == nil {
		if err := json.Unmarshal(b, &m.s); err != nil {
			log.Printf("gaming.json : %v", err)
		}
	}
	st, err := OpenStore(dbPath)
	m.store = st
	return m, err
}

// Run relit la bibliothèque toutes les 10 minutes, et tout de suite après un changement de réglages.
func (m *Module) Run(ctx context.Context) {
	t := time.NewTicker(10 * time.Minute)
	defer t.Stop()
	m.ollama.Last() // demandé dès maintenant, pour que la page sache déjà
	m.claudeCode.Last()
	for {
		m.refresh(ctx)
		m.refreshDeals(ctx, false)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-m.wake:
		}
	}
}

func (m *Module) refresh(ctx context.Context) {
	m.mu.Lock()
	s := m.s
	m.mu.Unlock()

	local := ReadLocal(FindSteam(), s.SteamID)
	info := SteamInfo{Found: local.Found, Path: local.Path, Users: local.Users, SteamID: s.SteamID, Source: "local"}
	if info.SteamID == "" && len(local.Users) > 0 {
		info.SteamID = local.Users[0].SteamID
	}
	games := local.games
	var errs []string

	if s.SteamAPIKey != "" && info.SteamID != "" {
		if p, err := m.web.Profile(ctx, s.SteamAPIKey, info.SteamID); err == nil {
			info.Profile = p
		} else {
			errs = append(errs, "profil Steam : "+err.Error())
		}
		if owned, err := m.web.OwnedGames(ctx, s.SteamAPIKey, info.SteamID); err == nil && len(owned) > 0 {
			info.Source = "api"
			for _, o := range owned { // l'API fait foi pour le temps de jeu, le disque pour l'installation
				g := games[o.AppID]
				if g == nil {
					g = &Game{AppID: o.AppID, HeaderURL: o.HeaderURL}
					games[o.AppID] = g
				}
				g.Name, g.PlaytimeMinutes, g.Playtime2Weeks = o.Name, max(g.PlaytimeMinutes, o.PlaytimeMinutes), o.Playtime2Weeks
				if o.LastPlayed != nil && (g.LastPlayed == nil || o.LastPlayed.After(*g.LastPlayed)) {
					g.LastPlayed = o.LastPlayed
				}
			}
		} else if err != nil {
			errs = append(errs, "bibliothèque Steam : "+err.Error())
		} else {
			errs = append(errs, "l'API Steam renvoie une bibliothèque vide : passe « Détails des jeux » en public dans la confidentialité de ton profil")
		}
	}

	m.showEarly(ctx, info, games)

	// Noms manquants (jeux joués mais désinstallés, sans clé API) : boutique Steam, gardés en cache.
	// 6 demandes en parallèle au plus, pour rester poli avec la boutique.
	if m.store != nil {
		names := m.store.Names(ctx)
		var missing []*Game
		for id, g := range games {
			if g.Name != "" || id <= 0 || id == 480 {
				continue
			}
			if n, ok := names[id]; ok {
				g.Name = n
			} else {
				missing = append(missing, g)
			}
		}
		if len(missing) > 200 {
			missing = missing[:200] // le reste au prochain tour (10 min)
		}
		sem := make(chan struct{}, 6)
		var wg sync.WaitGroup
		for _, g := range missing {
			wg.Add(1)
			sem <- struct{}{}
			go func(g *Game) {
				defer wg.Done()
				defer func() { <-sem }()
				if n, err := m.web.AppName(ctx, g.AppID); err == nil && n != "" {
					g.Name = n
					m.store.SetName(ctx, g.AppID, n)
				}
			}(g)
		}
		wg.Wait()
	}

	lib := make([]Game, 0, len(games))
	for _, g := range games {
		switch {
		case g.Name != "":
		case g.AppID < 0: // raccourci vers un jeu ajouté à la main dans Steam
			g.Name, g.HeaderURL = i18n.T("Jeu hors Steam"), ""
		case g.AppID == 480: // appli de test de Steam, utilisée par des jeux non officiels
			g.Name = i18n.T("Spacewar (jeu non officiel)")
		default:
			g.Name = i18n.T("Jeu " + strconv.Itoa(g.AppID))
		}
		lib = append(lib, *g)
	}
	SortLibrary(lib)

	lib = m.enrich(ctx, lib) // durée d'une partie, pour « À quoi je joue ce soir ? »

	now := time.Now().UTC()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.steam, m.library, m.lastErr, m.updated = info, lib, strings.Join(errs, " · "), &now
}

// showEarly montre tout de suite les jeux déjà nommés, au lancement : la suite passe par Internet et
// peut durer. updated reste vide, la page sait que la lecture continue.
func (m *Module) showEarly(ctx context.Context, info SteamInfo, games map[int]*Game) {
	m.mu.Lock()
	first := m.updated == nil
	m.mu.Unlock()
	if !first {
		return
	}
	names := map[int]string{}
	if m.store != nil {
		names = m.store.Names(ctx)
	}
	lib := []Game{}
	for id, g := range games {
		c := *g
		if c.Name == "" {
			c.Name = names[id]
		}
		if c.Name != "" && id > 0 && id != 480 {
			lib = append(lib, c)
		}
	}
	SortLibrary(lib)
	m.mu.Lock()
	m.steam, m.library = info, lib
	m.mu.Unlock()
}

// SortLibrary : derniers joués d'abord, puis par temps de jeu, puis par nom.
func SortLibrary(lib []Game) {
	sort.SliceStable(lib, func(i, j int) bool {
		a, b := lib[i], lib[j]
		switch {
		case a.LastPlayed != nil && b.LastPlayed != nil && !a.LastPlayed.Equal(*b.LastPlayed):
			return a.LastPlayed.After(*b.LastPlayed)
		case (a.LastPlayed != nil) != (b.LastPlayed != nil):
			return a.LastPlayed != nil
		case a.PlaytimeMinutes != b.PlaytimeMinutes:
			return a.PlaytimeMinutes > b.PlaytimeMinutes
		}
		return strings.ToLower(a.Name) < strings.ToLower(b.Name)
	})
}

func ComputeStats(lib []Game, now time.Time) Stats {
	st := Stats{Games: len(lib)}
	mins, mins2 := 0, 0
	for _, g := range lib {
		mins += g.PlaytimeMinutes
		mins2 += g.Playtime2Weeks
		if g.Installed {
			st.Installed++
		}
		if g.LastPlayed != nil && g.LastPlayed.Year() == now.Year() {
			st.PlayedThisYear++
		}
	}
	st.TotalHours = float64(mins*10/60) / 10
	st.Hours2Weeks = float64(mins2*10/60) / 10
	return st
}

func (m *Module) public() PublicSettings {
	s := m.s
	return PublicSettings{
		SteamKey: s.SteamAPIKey != "", SteamID: s.SteamID, YouTubeKey: s.YouTubeAPIKey != "",
		AIKind: s.AI.Kind, AIBaseURL: s.AI.BaseURL, AIModel: s.AI.Model, AIKeySet: s.AI.APIKey != "", AIReady: s.AI.Ready(),
	}
}

// fillAI ajoute l'état de l'IA automatique (Ollama) et le modèle réellement utilisé.
// wait : attendre la réponse d'Ollama, ou prendre la dernière connue (page qui s'ouvre).
func (m *Module) fillAI(ctx context.Context, p *PublicSettings, wait bool) {
	m.mu.Lock()
	eff := m.s.AI
	m.mu.Unlock()
	if wait {
		p.Ollama = m.ollama.Status(ctx)
		p.ClaudeCode = m.claudeCode.Status(ctx)
	} else {
		p.Ollama = m.ollama.Last()
		p.ClaudeCode = m.claudeCode.Last()
	}
	if eff.Kind == "" {
		eff = m.autoAI(eff, p.Ollama)
	}
	p.AIReady = eff.Ready()
	p.AIModelUsed = eff.UsedModel()
}

func (m *Module) Overview(ctx context.Context) Overview {
	m.mu.Lock()
	ov := Overview{Steam: m.steam, Settings: m.public(), Library: m.library, Error: m.lastErr, UpdatedAt: m.updated, Current: m.current}
	m.mu.Unlock()
	m.fillAI(ctx, &ov.Settings, false)
	if ov.Library == nil {
		ov.Library = []Game{}
	}
	if ov.Steam.Users == nil {
		ov.Steam.Users = []SteamUser{}
	}
	ov.Stats = ComputeStats(ov.Library, time.Now())
	ov.Goals, ov.Notes, ov.Tutorials, ov.Sessions = []Goal{}, []Note{}, []Tutorial{}, []Session{}
	if m.store != nil {
		now := time.Now()
		if s, err := m.store.Sessions(ctx, now.AddDate(0, 0, -30), 200); err == nil {
			ov.Sessions = s
		}
		ov.Sessions = mergeCurrent(ov.Sessions, ov.Current)
		ov.SessionStats = ComputeSessionStats(ov.Sessions, now)
		ov.FPS = m.fps.Status()
		if g, err := m.store.Goals(ctx); err == nil {
			ov.Goals = g
		}
		if n, err := m.store.Notes(ctx); err == nil {
			ov.Notes = n
		}
		if t, err := m.store.Tutorials(ctx); err == nil {
			ov.Tutorials = t
		}
	}
	return ov
}

func (m *Module) gameName(appID int) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, g := range m.library {
		if g.AppID == appID {
			return g.Name
		}
	}
	return ""
}

func (m *Module) playtime(appID int) int {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, g := range m.library {
		if g.AppID == appID {
			return g.PlaytimeMinutes
		}
	}
	return 0
}

// SearchResult : POST /api/gaming/search.
type SearchResult struct {
	Query    string            `json:"query"`
	Game     string            `json:"game"`
	Notes    []Source          `json:"notes"`
	YouTube  []Source          `json:"youtube"`
	Guides   []Source          `json:"guides"`
	Links    map[string]string `json:"links"` // recherches à ouvrir dans le navigateur
	Warnings []string          `json:"warnings"`
}

func (m *Module) Search(ctx context.Context, appID int, query, gameName string) SearchResult {
	m.mu.Lock()
	s := m.s
	m.mu.Unlock()
	if gameName == "" {
		gameName = m.gameName(appID)
	}
	full := strings.TrimSpace(gameName + " " + query)
	r := SearchResult{Query: query, Game: gameName, Notes: []Source{}, YouTube: []Source{}, Guides: []Source{}, Warnings: []string{},
		Links: map[string]string{"youtube": YouTubeSearchURL(full)}}
	if appID > 0 {
		r.Links["guides"] = SteamGuidesURL(appID, query)
	}

	// Mes notes sur ce jeu (affichées pour info : l'IA les reçoit toutes d'office)
	if m.store != nil {
		notes, _ := m.store.Notes(ctx)
		for _, n := range notes {
			if n.AppID == appID {
				r.Notes = append(r.Notes, Source{Kind: "note", ID: n.ID, Title: n.Title, Author: "moi", Description: clip(n.Content, 600), Published: n.UpdatedAt.Format(time.RFC3339)})
			}
		}
	}

	var wg sync.WaitGroup
	var mu sync.Mutex
	if s.YouTubeAPIKey != "" {
		wg.Add(1)
		go func() {
			defer wg.Done()
			v, err := m.web.YouTubeSearch(ctx, s.YouTubeAPIKey, full)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				r.Warnings = append(r.Warnings, "YouTube : "+err.Error())
				return
			}
			r.YouTube = v
		}()
	} else {
		r.Warnings = append(r.Warnings, "Pas de clé YouTube : ouvre la recherche dans ton navigateur, ou ajoute une clé dans les réglages pour voir les vidéos ici.")
	}
	if s.SteamAPIKey != "" && appID > 0 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			g, err := m.web.SteamGuides(ctx, s.SteamAPIKey, appID, query)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				r.Warnings = append(r.Warnings, "Guides Steam : "+err.Error())
				return
			}
			r.Guides = g
		}()
	} else if appID > 0 {
		r.Warnings = append(r.Warnings, "Pas de clé Steam : les guides s'ouvrent sur le site de Steam.")
	}
	wg.Wait()
	return r
}

const tutorSystem = `Tu es un coach de jeux vidéo francophone. Tu écris des tutoriels détaillés, concrets et fiables, en Markdown (titres ##, listes, **gras**).
Appuie-toi d'abord sur les sources fournies (notes du joueur : build, stratégie, mémo ; guides Steam, vidéos YouTube) et cite-les avec leur numéro, par exemple [2].\nTiens compte des objectifs du joueur et de ce que ses notes disent de son équipement : le tuto doit partir de là où il en est.
Pour les vidéos, tu ne vois que le titre et la description : ne prétends pas avoir regardé la vidéo.
Si une information manque dans les sources et que tu n'en es pas sûr, dis-le plutôt que d'inventer des chiffres, des noms d'objets ou des emplacements.
Adapte le niveau au temps de jeu du joueur. Termine par la liste des sources utilisées.`

// TutorialPrompt construit la demande envoyée à l'IA (séparé pour être testé).
func TutorialPrompt(game string, playMinutes int, question string, goals []Goal, sources []Source) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Jeu : %s\n", game)
	if playMinutes > 0 {
		fmt.Fprintf(&b, "Temps de jeu du joueur : %d h\n", playMinutes/60)
	}
	fmt.Fprintf(&b, "Demande : %s\n", question)
	if len(goals) > 0 {
		b.WriteString("\nObjectifs du joueur sur ce jeu (adapte le tuto à ceux qui sont en cours) :\n")
		for _, g := range goals {
			state := "en cours"
			if g.Done {
				state = "atteint"
			}
			fmt.Fprintf(&b, "- %s (%s)", g.Title, state)
			if g.TargetHours > 0 {
				fmt.Fprintf(&b, ", %d h visées", g.TargetHours)
			}
			b.WriteString("\n")
		}
	}
	b.WriteString("\nSources (notes du joueur, puis sources choisies) :\n")
	labels := map[string]string{"note": "note du joueur", "guide": "guide Steam", "youtube": "vidéo YouTube"}
	for i, s := range sources {
		fmt.Fprintf(&b, "\n[%d] (%s) %s", i+1, labels[s.Kind], s.Title)
		if s.Author != "" && s.Kind != "note" {
			fmt.Fprintf(&b, " · %s", s.Author)
		}
		if s.Score > 0 {
			fmt.Fprintf(&b, " · %d avis positifs", s.Score)
		}
		if s.URL != "" {
			fmt.Fprintf(&b, "\n%s", s.URL)
		}
		if s.Description != "" {
			fmt.Fprintf(&b, "\n%s", s.Description)
		}
		b.WriteString("\n")
	}
	if len(sources) == 0 {
		b.WriteString("(aucune : réponds avec tes connaissances, en signalant ce qui est incertain)\n")
	}
	b.WriteString("\nRédige le tuto : objectif, prérequis (niveau, statistiques, équipement), étapes détaillées, erreurs à éviter, variantes possibles.")
	return b.String()
}

var modelRe = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,79}$`)

var steamIDRe = regexp.MustCompile(`^7656119\d{10}$`)

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/gaming", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview(r.Context()))
	})

	// IA automatique : état d'Ollama (relu souvent pendant un téléchargement).
	add("GET /api/gaming/ai", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		p := m.public()
		m.mu.Unlock()
		m.fillAI(r.Context(), &p, true)
		httpx.JSON(w, p)
	})
	// Essaie l'IA réglée avec une toute petite demande, pour dire tout de suite si la clé marche.
	add("POST /api/gaming/ai/test", func(w http.ResponseWriter, r *http.Request) {
		ai := m.effectiveAI(r.Context())
		if !ai.Ready() {
			httpx.Error(w, http.StatusConflict, "colle d'abord ta clé, puis enregistre")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		if _, err := ai.Generate(ctx, "Réponds seulement : ok", "ok ?"); err != nil {
			log.Printf("essai de l'IA : %v", err)
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/gaming/ai/pull", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Model string `json:"model"`
		}
		if !httpx.Decode(w, r, 512, &in) {
			return
		}
		model := strings.TrimSpace(in.Model)
		if model == "" {
			model = RecommendedModel
		}
		if !modelRe.MatchString(model) {
			httpx.Error(w, http.StatusBadRequest, "nom de modèle invalide")
			return
		}
		if !m.ollama.Status(r.Context()).Running {
			httpx.Error(w, http.StatusConflict, "Ollama n'est pas lancé : installe-le depuis ollama.com, puis réessaie")
			return
		}
		if err := m.ollama.Pull(model); err != nil {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		w.WriteHeader(http.StatusAccepted)
	})

	m.dealsRoutes(add)

	add("PUT /api/gaming/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			SteamAPIKey   *string `json:"steamApiKey"` // absent = inchangé, "" = retirer
			SteamID       *string `json:"steamId"`
			YouTubeAPIKey *string `json:"youtubeApiKey"`
			AI            *struct {
				Kind    string  `json:"kind"`
				BaseURL string  `json:"baseUrl"`
				APIKey  *string `json:"apiKey"`
				Model   string  `json:"model"`
			} `json:"ai"`
		}
		if !httpx.Decode(w, r, 8192, &in) {
			return
		}
		m.mu.Lock()
		s := m.s
		if in.SteamAPIKey != nil {
			s.SteamAPIKey = strings.TrimSpace(*in.SteamAPIKey)
		}
		if in.SteamID != nil {
			id := strings.TrimSpace(*in.SteamID)
			if id != "" && !steamIDRe.MatchString(id) {
				m.mu.Unlock()
				httpx.Error(w, http.StatusBadRequest, "SteamID invalide : 17 chiffres commençant par 7656119")
				return
			}
			s.SteamID = id
		}
		if in.YouTubeAPIKey != nil {
			s.YouTubeAPIKey = strings.TrimSpace(*in.YouTubeAPIKey)
		}
		if in.AI != nil {
			switch in.AI.Kind {
			case "", "anthropic", "openrouter", "groq", "mistral", "openai", "off":
			case claudeCodeKind:
				if !claudeCodeAllowed() {
					m.mu.Unlock()
					httpx.Error(w, http.StatusForbidden, "Claude Code n'est pas activé dans Hune sur ce PC")
					return
				}
			default:
				m.mu.Unlock()
				httpx.Error(w, http.StatusBadRequest, "type d'IA inconnu")
				return
			}
			base := strings.TrimSpace(in.AI.BaseURL)
			if in.AI.Kind == "openai" && !strings.HasPrefix(base, "http://") && !strings.HasPrefix(base, "https://") {
				m.mu.Unlock()
				httpx.Error(w, http.StatusBadRequest, "adresse de l'IA : elle commence par http:// ou https://")
				return
			}
			if !s.AI.keepsKey(in.AI.Kind, base) { // changement de service : l'ancienne clé ne sert plus
				s.AI.APIKey = ""
			}
			s.AI.Kind, s.AI.BaseURL, s.AI.Model = in.AI.Kind, base, strings.TrimSpace(in.AI.Model)
			if in.AI.APIKey != nil {
				s.AI.APIKey = cleanKey(*in.AI.APIKey)
			}
		}
		b, _ := json.MarshalIndent(s, "", "  ")
		_ = os.MkdirAll(filepath.Dir(m.path), 0o700)
		if err := safefile.Write(m.path, b, 0o600); err != nil {
			m.mu.Unlock()
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer les réglages")
			return
		}
		m.s = s
		pub := m.public()
		m.mu.Unlock()
		select {
		case m.wake <- struct{}{}:
		default:
		}
		httpx.JSON(w, pub)
	})

	add("GET /api/gaming/games/{appid}/achievements", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("appid"))
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, "appid")
			return
		}
		m.mu.Lock()
		key, sid := m.s.SteamAPIKey, m.steam.SteamID
		m.mu.Unlock()
		if key == "" || sid == "" {
			httpx.Error(w, http.StatusPreconditionFailed, "ajoute une clé API Steam dans les réglages pour voir les succès")
			return
		}
		list, err := m.web.Achievements(r.Context(), key, sid, id)
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, list)
	})

	add("POST /api/gaming/search", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			AppID int    `json:"appId"`
			Game  string `json:"game"`
			Query string `json:"query"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		in.Query = strings.TrimSpace(in.Query)
		if in.Query == "" || utf8.RuneCountInString(in.Query) > 300 {
			httpx.Error(w, http.StatusBadRequest, "écris ta recherche (300 caractères max)")
			return
		}
		httpx.JSON(w, m.Search(r.Context(), in.AppID, in.Query, strings.TrimSpace(in.Game)))
	})

	add("POST /api/gaming/tutorials", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			AppID    int      `json:"appId"`
			Game     string   `json:"game"`
			Question string   `json:"question"`
			Sources  []Source `json:"sources"`
		}
		if !httpx.Decode(w, r, 64<<10, &in) || !m.need(w) {
			return
		}
		in.Question = strings.TrimSpace(in.Question)
		if in.Question == "" || utf8.RuneCountInString(in.Question) > 500 || len(in.Sources) > 12 {
			httpx.Error(w, http.StatusBadRequest, "une question (500 caractères max) et 12 sources au plus")
			return
		}
		// Les notes du joueur sur ce jeu sont toutes ajoutées d'office, en entier et en tête
		// (relues en base) : plus besoin de les cocher. Les sources web cochées suivent.
		sources := []Source{}
		notes, _ := m.store.Notes(r.Context())
		for _, n := range notes {
			if n.AppID == in.AppID {
				sources = append(sources, Source{Kind: "note", ID: n.ID, Title: n.Title, Author: "moi", Description: clip(n.Content, 6000), Published: n.UpdatedAt.Format(time.RFC3339)})
			}
		}
		for _, s := range in.Sources {
			if s.Kind != "note" {
				s.Description = clip(s.Description, 1500)
				sources = append(sources, s)
			}
		}
		in.Sources = sources
		// Les objectifs du joueur sur ce jeu orientent le tuto (« battre Malenia »…).
		goals := []Goal{}
		all, _ := m.store.Goals(r.Context())
		for _, g := range all {
			if g.AppID == in.AppID {
				goals = append(goals, g)
			}
		}
		ai := m.effectiveAI(r.Context())
		game := in.Game
		if game == "" {
			game = m.gameName(in.AppID)
		}
		text, err := ai.Generate(r.Context(), i18n.Prompt(tutorSystem), TutorialPrompt(game, m.playtime(in.AppID), in.Question, goals, in.Sources))
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		t, err := m.store.AddTutorial(r.Context(), Tutorial{AppID: in.AppID, Question: in.Question, Content: text, Sources: in.Sources, Model: ai.UsedModel()})
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusCreated)
		httpx.JSON(w, t)
	})

	add("POST /api/gaming/goals", func(w http.ResponseWriter, r *http.Request) {
		var g Goal
		if !httpx.Decode(w, r, 4096, &g) || !m.need(w) {
			return
		}
		g.Title = strings.TrimSpace(g.Title)
		if g.Title == "" || utf8.RuneCountInString(g.Title) > 140 || g.TargetHours < 0 || g.TargetHours > 100000 {
			httpx.Error(w, http.StatusBadRequest, "titre obligatoire (140 caractères max)")
			return
		}
		out, err := m.store.AddGoal(r.Context(), g)
		if err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusCreated)
		httpx.JSON(w, out)
	})
	add("PUT /api/gaming/goals/{id}", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Done bool `json:"done"`
		}
		if !httpx.Decode(w, r, 1024, &in) || !m.need(w) {
			return
		}
		if ok, err := m.store.SetGoalDone(r.Context(), r.PathValue("id"), in.Done); err != nil || !ok {
			httpx.Error(w, http.StatusNotFound, "objectif introuvable")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/gaming/notes", func(w http.ResponseWriter, r *http.Request) {
		var n Note
		if !httpx.Decode(w, r, 64<<10, &n) || !m.need(w) {
			return
		}
		n.Title, n.Content = strings.TrimSpace(n.Title), strings.TrimSpace(n.Content)
		n.Kind = "note" // une seule catégorie depuis la v0.8.1 (avant : « build » ou « note »)
		if n.Title == "" || utf8.RuneCountInString(n.Title) > 140 || utf8.RuneCountInString(n.Content) > 20000 {
			httpx.Error(w, http.StatusBadRequest, "titre obligatoire, texte de 20 000 caractères max")
			return
		}
		out, ok, err := m.store.SaveNote(r.Context(), n)
		if err != nil || !ok {
			httpx.Error(w, http.StatusNotFound, "note introuvable")
			return
		}
		httpx.JSON(w, out)
	})
	for _, table := range []string{"goals", "notes", "tutorials"} {
		add("DELETE /api/gaming/"+table+"/{id}", func(w http.ResponseWriter, r *http.Request) {
			if !m.need(w) {
				return
			}
			if ok, err := m.store.Delete(r.Context(), table, r.PathValue("id")); err != nil || !ok {
				httpx.Error(w, http.StatusNotFound, "introuvable")
				return
			}
			w.WriteHeader(http.StatusNoContent)
		})
	}
}

func (m *Module) need(w http.ResponseWriter) bool {
	if m.store == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "base gaming.db indisponible")
		return false
	}
	return true
}
