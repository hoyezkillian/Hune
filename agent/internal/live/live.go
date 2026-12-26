// Package live : le Mode Live. Avant le stream, il propose de fermer les programmes
// gourmands, règle le titre et la catégorie Twitch et lance le stream dans OBS.
// Pendant, il suit le PC, OBS (images perdues, rendu, encodeur) et les spectateurs.
// Après, il écrit un rapport qui croise tout ça, et peut l'envoyer sur Discord.
// L'annonce « en live » part dans le salon Discord choisi dès que le live démarre.
package live

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
	"github.com/hoyezkillian/hune/agent/internal/text"
)

// Settings : live.json, lisible par toi seul. Mot de passe et webhooks ne repartent jamais vers la page.
type Settings struct {
	OBSAddr         string `json:"obsAddr"` // localhost:4455 par défaut
	OBSPassword     string `json:"obsPassword"`
	Announce        bool   `json:"announce"`
	AnnounceWebhook string `json:"announceWebhook"` // salon #alerte-live
	AnnounceText    string `json:"announceText"`    // {chaine} {titre} {jeu} {lien}
	Recap           bool   `json:"recap"`
	RecapWebhook    string `json:"recapWebhook"` // salon #recap-live
	// Favorites : les scènes marquées d'une étoile, proposées en premier quand on prépare un live.
	Favorites []string `json:"favorites,omitempty"`
}

const defaultAnnounce = "🔴 **{chaine}** est en live : {titre}\n🎮 {jeu}\n{lien}"

type Public struct {
	OBSAddr      string `json:"obsAddr"`
	OBSPassword  bool   `json:"obsPassword"`
	Announce     bool   `json:"announce"`
	AnnounceHint string `json:"announceHint"`
	AnnounceText string `json:"announceText"`
	Recap        bool   `json:"recap"`
	RecapHint    string `json:"recapHint"`
}

// Twitch : ce que le Mode Live demande à HUNE Studio.
type Twitch interface {
	LiveNow() (live bool, title, game string, viewers int)
	ChannelInfo() (channel, title, game string, connected bool)
	SetChannel(ctx context.Context, title, gameID string) error
	Wake()
}

// Game : la partie en cours vue par HUNE Gaming.
type Game struct {
	Name    string
	FPS     *float64
	GPUTemp *float64
	Exes    []string
}

type Deps struct {
	Procs   func() []ProcInfo           // programmes regroupés par nom (HUNE Network)
	Metrics func() (cpu, ram float64)   // charge du PC en %
	Game    func(context.Context) *Game // nil sans partie en cours
	Risk    func() string               // low, medium, high (module HUNE Security)
	Twitch  Twitch
	// LiveSince : début du live d'après Twitch, zéro sans live. Optionnel.
	LiveSince func() time.Time
	// PageOpen : la page de Hune (chat, défi) qui porte cet identifiant est-elle ouverte dans OBS ?
	PageOpen func(id string) bool
}

type current struct {
	ID        string
	Start     time.Time
	Source    string // obs ou twitch
	Title     string
	Game      string
	Samples   []Sample
	Announced bool
	Notified  bool // OnStart appelé
	UsedOBS   bool
	lastLive  time.Time
}

type Module struct {
	path string
	deps Deps
	obs  *OBS
	view *OBS // seconde liaison, pour les images seulement : l'aperçu n'attend pas la lecture des scènes

	mu         sync.Mutex
	s          Settings
	cur        *current
	obsStats   *OBSStats
	obsErr     string
	obsRun     bool // OBS ouvert, lu à obsRunAt
	obsRunAt   time.Time
	pagesAt    time.Time // dernière vérification des chats posés dans OBS (chat.go)
	busyUntil  time.Time // OBS saute des images en plein live : l'aperçu ralentit jusque-là
	discordErr string
	reports    []Report
	announced  time.Time   // dernière annonce Discord : un live n'est annoncé qu'une fois, même si Hune redémarre
	desc       Description // pour l'annonce du prochain live (plan.go)
	quick      quickState
	video      videoState

	// OnSceneRenamed est appelé quand une scène change de nom depuis Hune (raccourcis). Optionnel.
	OnSceneRenamed func(from, to string)
	// OnStart est appelé une fois par live, quand il est visible sur Twitch (ou après 3 min
	// d'OBS). Pas pour un live déjà bien entamé que Hune découvre en démarrant.
	OnStart func(channel, title, game string)
}

func New(path string, deps Deps) *Module {
	m := &Module{path: path, deps: deps, s: Settings{OBSAddr: "localhost:4455"}}
	if b, err := os.ReadFile(path); err == nil {
		var f struct {
			Settings    Settings    `json:"settings"`
			Reports     []Report    `json:"reports"`
			Description Description `json:"description"`
			Announced   time.Time   `json:"announcedAt"`
		}
		if err := json.Unmarshal(b, &f); err != nil {
			log.Printf("live.json : %v", err)
		} else {
			m.s, m.reports, m.desc, m.announced = f.Settings, f.Reports, f.Description, f.Announced
		}
	}
	m.obs, m.view = NewOBS(m.s.OBSAddr, m.s.OBSPassword), NewOBS(m.s.OBSAddr, m.s.OBSPassword)
	m.obs.decorDir = filepath.Join(filepath.Dir(path), "obs-images")
	return m
}

func (m *Module) saveLocked() error {
	b, _ := json.MarshalIndent(map[string]any{"settings": m.s, "reports": m.reports, "description": m.desc, "announcedAt": m.announced}, "", "  ")
	return safefile.Write(m.path, b, 0o600)
}

func newID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// IsLive dit si un live est en cours.
func (m *Module) IsLive() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.cur != nil
}

// Run suit OBS et Twitch toutes les 5 s, démarre et termine les lives tout seul.
func (m *Module) Run(ctx context.Context) {
	t := time.NewTicker(5 * time.Second)
	defer t.Stop()
	defer m.obs.Close()
	defer m.view.Close()
	defer func() { // ctx est déjà fini quand Hune se ferme
		bye, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		m.stopVideo(bye)
	}()
	tick := 0
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		tick++
		m.step(ctx, tick)
		m.keepPages(ctx)
		m.checkVideo(ctx)
	}
}

// struggling : en live, OBS a sauté plus de 1 % des images entre deux mesures.
func struggling(before, after *OBSStats) bool {
	if before == nil || after == nil || !before.Streaming || !after.Streaming {
		return false
	}
	over := func(skipped, total int) bool { return total > 0 && skipped*100 > total }
	return over(after.RenderSkipped-before.RenderSkipped, after.RenderTotal-before.RenderTotal) ||
		over(after.EncodeSkipped-before.EncodeSkipped, after.EncodeTotal-before.EncodeTotal)
}

// lateStart : au-delà, un live qu'on découvre n'est plus un live qui commence.
const lateStart = 15 * time.Minute

func (m *Module) step(ctx context.Context, tick int) {
	m.mu.Lock()
	obsOn := m.s.OBSAddr != ""
	m.mu.Unlock()

	var st *OBSStats
	obsErr := ""
	if obsOn {
		if s, err := m.obs.Stats(ctx); err == nil {
			st = &s
		} else {
			obsErr = err.Error()
		}
	}
	twLive, twTitle, twGame, viewers := m.deps.Twitch.LiveNow()
	now := time.Now().UTC()

	m.mu.Lock()
	if struggling(m.obsStats, st) {
		m.busyUntil = now.Add(30 * time.Second)
	}
	m.obsStats, m.obsErr = st, obsErr
	streaming := st != nil && st.Streaming
	c := m.cur

	switch {
	case c == nil && (streaming || twLive): // le live commence
		src := "twitch"
		if streaming {
			src = "obs"
		}
		c = &current{ID: newID(), Start: now, Source: src, lastLive: now}
		m.cur = c
	case c != nil && !streaming && !twLive:
		// OBS arrêté : fin tout de suite. Sans OBS, Twitch met un peu de temps : on attend 4 min.
		if (c.UsedOBS && st != nil) || now.Sub(c.lastLive) > 4*time.Minute {
			m.cur = nil
			m.mu.Unlock()
			m.finish(ctx, c)
			return
		}
	}
	if c == nil {
		m.mu.Unlock()
		return
	}
	if streaming || twLive {
		c.lastLive = now
	}
	if st != nil && streaming {
		c.UsedOBS = true
	}
	_, infoTitle, infoGame, _ := m.deps.Twitch.ChannelInfo()
	if twTitle == "" {
		twTitle, twGame = infoTitle, infoGame
	}
	c.Title, c.Game = twTitle, twGame
	m.mu.Unlock()

	// Mesure
	cpu, ram := m.deps.Metrics()
	x := Sample{T: now, Viewers: viewers, CPU: round1(cpu), RAM: round1(ram)}
	if st != nil {
		x.OBSCPU, x.FPS = round1(st.CPU), round1(st.FPS)
		x.Dropped, x.Total = st.DroppedFrames, st.TotalFrames
		x.RenderSkipped, x.RenderTotal, x.EncodeSkipped, x.EncodeTotal = st.RenderSkipped, st.RenderTotal, st.EncodeSkipped, st.EncodeTotal
		if st.DurationMs > 0 {
			x.Kbps = float64(int(float64(st.Bytes) * 8 / float64(st.DurationMs))) // octets/ms → kbit/s
		}
	}
	if g := m.deps.Game(ctx); g != nil {
		x.Game, x.GameFPS, x.GPUTemp = g.Name, g.FPS, g.GPUTemp
	}

	since := m.liveSince(c.Start, st, twLive, now)

	m.mu.Lock()
	if m.cur == c && len(c.Samples) < 12*3600/5 { // 12 h au plus
		c.Samples = append(c.Samples, x)
	}
	if m.announced.After(since) { // déjà fait avant un redémarrage de Hune
		c.Announced = true
	}
	announce := !c.Announced && m.s.Announce && m.s.AnnounceWebhook != "" && (twLive || now.Sub(c.Start) > 3*time.Minute)
	if announce {
		c.Announced, m.announced = true, now
	}
	started := !c.Notified && (twLive || now.Sub(c.Start) > 3*time.Minute)
	if started {
		c.Notified = true
	}
	s, desc := m.s, m.desc.current(now)
	if announce {
		m.desc = Description{} // elle ne sert qu'une fois
		if err := m.saveLocked(); err != nil {
			log.Printf("live.json : %v", err)
		}
	}
	m.mu.Unlock()

	if started && m.OnStart != nil && (st == nil || st.DurationMs < lateStart.Milliseconds()) {
		ch, _, _, _ := m.deps.Twitch.ChannelInfo()
		m.OnStart(ch, c.Title, c.Game)
	}
	if !twLive && tick%4 == 0 { // OBS diffuse mais Twitch ne l'a pas encore vu : on relit plus souvent
		m.deps.Twitch.Wake()
	}
	if announce {
		ch, _, _, _ := m.deps.Twitch.ChannelInfo()
		m.post(ctx, s.AnnounceWebhook, "", withDescription(AnnounceMessage(s.AnnounceText, ch, c.Title, c.Game), desc))
	}
}

// liveSince : le vrai début du live, que Hune n'a pas toujours vu.
func (m *Module) liveSince(seen time.Time, st *OBSStats, twLive bool, now time.Time) time.Time {
	since := seen
	if st != nil && st.Streaming {
		if t := now.Add(-time.Duration(st.DurationMs) * time.Millisecond); t.Before(since) {
			since = t
		}
	}
	if twLive && m.deps.LiveSince != nil {
		if t := m.deps.LiveSince(); !t.IsZero() && t.Before(since) {
			since = t
		}
	}
	return since
}

// AnnounceMessage remplit le modèle du message « en live ».
func AnnounceMessage(tpl, channel, title, game string) string {
	if strings.TrimSpace(tpl) == "" {
		tpl = i18n.T(defaultAnnounce)
	}
	if game == "" {
		game = i18n.T("Discussion")
	}
	link := ""
	if channel != "" {
		link = "https://www.twitch.tv/" + channel
	}
	return strings.NewReplacer("{chaine}", channel, "{titre}", title, "{jeu}", game, "{lien}", link).Replace(tpl)
}

func (m *Module) finish(ctx context.Context, c *current) {
	if len(c.Samples) < 12 { // moins d'une minute : fausse alerte
		return
	}
	r := BuildReport(c.ID, c.Title, c.Game, c.Samples, c.UsedOBS)
	m.mu.Lock()
	m.reports = append([]Report{r}, m.reports...)
	if len(m.reports) > 30 {
		m.reports = m.reports[:30]
	}
	if err := m.saveLocked(); err != nil {
		log.Printf("live.json : %v", err)
	}
	s := m.s
	m.mu.Unlock()
	if s.Recap && s.RecapWebhook != "" {
		m.post(ctx, s.RecapWebhook, i18n.T("Rapport du live")+" · "+r.Title, RecapText(r))
	}
}

// RecapText : le rapport en quelques lignes, pour Discord.
func RecapText(r Report) string {
	var b strings.Builder
	line := func(format string, a ...any) { b.WriteString(i18n.T(fmt.Sprintf(format, a...))) }
	fmt.Fprintf(&b, "**%s** · %s\n", duration(r.Minutes), r.Game)
	if r.PeakViewers > 0 {
		line("👀 pic à %d spectateurs, %d en moyenne\n", r.PeakViewers, r.AvgViewers)
	}
	if r.HasOBS {
		line("📡 images perdues : %s %% réseau · %s %% rendu · %s %% encodeur\n", text.Dec(r.DroppedPct), text.Dec(r.RenderPct), text.Dec(r.EncodePct))
	}
	cpu := fmt.Sprintf("🖥️ CPU %.0f %% en moyenne, %.0f %% au plus", r.CPUAvg, r.CPUMax)
	if r.GameFPSAvg != nil {
		cpu += fmt.Sprintf(" · jeu à %.0f FPS", *r.GameFPSAvg)
	}
	line("%s\n\n%s", cpu, r.Verdict)
	for _, mo := range r.Moments {
		if mo.Kind != "peak" {
			line("\n• à %s : %s (%d spectateurs)", duration(mo.Offset), mo.Text, mo.Viewers)
		}
	}
	return b.String()
}

func duration(min int) string {
	if min < 60 {
		return fmt.Sprintf("%d min", min)
	}
	return fmt.Sprintf("%d h %02d", min/60, min%60)
}

func (m *Module) post(ctx context.Context, hook, title, text string) {
	var err error
	if title == "" {
		err = alerts.PostText(ctx, hook, text)
	} else {
		err = alerts.Post(ctx, hook, title, text, 0x9146ff)
	}
	m.mu.Lock()
	m.discordErr = ""
	if err != nil {
		m.discordErr = err.Error()
	}
	m.mu.Unlock()
}

// ── API ──

type Check struct {
	Level string `json:"level"` // ok, warning
	Text  string `json:"text"`
}

type Overview struct {
	Active bool       `json:"active"`
	Start  *time.Time `json:"start"`
	Source string     `json:"source"`
	Title  string     `json:"title"`
	Game   string     `json:"game"`
	Recent []Sample   `json:"recent"` // 10 dernières minutes, une mesure toutes les 30 s
	Now    *Sample    `json:"now"`
	OBS    struct {
		Configured bool      `json:"configured"`
		Connected  bool      `json:"connected"`
		Error      string    `json:"error"`
		Stats      *OBSStats `json:"stats"`
	} `json:"obs"`
	Twitch struct {
		Channel   string `json:"channel"`
		Title     string `json:"title"`
		Game      string `json:"game"`
		Connected bool   `json:"connected"`
	} `json:"twitch"`
	Heavy        []Heavy  `json:"heavy"`
	Checks       []Check  `json:"checks"`
	Settings     Public   `json:"settings"`
	Description  string   `json:"description"` // attend l'annonce du prochain live
	DiscordError string   `json:"discordError"`
	Reports      []Report `json:"reports"` // graphique seulement pour le dernier
}

func hint(h string) string {
	if h == "" {
		return ""
	}
	return "…" + h[max(0, len(h)-4):]
}

func (m *Module) Overview(ctx context.Context) Overview {
	var ov Overview
	ov.Twitch.Channel, ov.Twitch.Title, ov.Twitch.Game, ov.Twitch.Connected = m.deps.Twitch.ChannelInfo()
	var spare []string
	if g := m.deps.Game(ctx); g != nil {
		spare = g.Exes
	}
	ov.Heavy = Propose(m.deps.Procs(), spare)

	m.mu.Lock()
	s := m.s
	ov.Settings = Public{OBSAddr: s.OBSAddr, OBSPassword: s.OBSPassword != "", Announce: s.Announce, AnnounceHint: hint(s.AnnounceWebhook),
		AnnounceText: s.AnnounceText, Recap: s.Recap, RecapHint: hint(s.RecapWebhook)}
	if ov.Settings.AnnounceText == "" {
		ov.Settings.AnnounceText = i18n.T(defaultAnnounce)
	}
	ov.OBS.Configured, ov.OBS.Error, ov.OBS.Stats = s.OBSAddr != "", m.obsErr, m.obsStats
	ov.OBS.Connected = m.obsStats != nil
	ov.DiscordError, ov.Description = m.discordErr, m.desc.current(time.Now())
	if c := m.cur; c != nil {
		start := c.Start
		ov.Active, ov.Start, ov.Source, ov.Title, ov.Game = true, &start, c.Source, c.Title, c.Game
		ov.Recent = []Sample{}
		from := time.Now().Add(-10 * time.Minute)
		for i, x := range c.Samples {
			if x.T.After(from) && (i%6 == 0 || i == len(c.Samples)-1) {
				ov.Recent = append(ov.Recent, x)
			}
		}
		if n := len(c.Samples); n > 0 {
			last := c.Samples[n-1]
			ov.Now = &last
		}
	}
	ov.Reports = make([]Report, 0, len(m.reports))
	for i, r := range m.reports {
		if i > 0 {
			r.Samples = nil
		}
		ov.Reports = append(ov.Reports, r)
	}
	m.mu.Unlock()

	// Vérifications avant le live
	add := func(level, text string) { ov.Checks = append(ov.Checks, Check{Level: level, Text: text}) }
	ov.Checks = []Check{}
	switch {
	case !ov.OBS.Configured:
		add("warning", "OBS n'est pas relié : ouvre « Réglages »")
	case !ov.OBS.Connected:
		add("warning", ov.OBS.Error)
	default:
		add("ok", "OBS est prêt")
	}
	if ov.Twitch.Connected {
		add("ok", "Compte Twitch connecté")
	} else {
		add("warning", "Compte Twitch pas encore connecté")
	}
	if s.Announce && s.AnnounceWebhook != "" {
		add("ok", "Discord sera prévenu au début du live")
	} else {
		add("warning", "Pas d'annonce sur Discord : ouvre « Réglages » pour l'activer")
	}
	if risk := m.deps.Risk(); risk == "high" {
		add("warning", "Ton PC a un problème de sécurité : regarde HUNE Security avant de lancer")
	}
	if n := len(ov.Heavy); n > 0 {
		add("warning", fmt.Sprintf("%d programme%s gourmand%s ouvert%s", n, plural(n), plural(n), plural(n)))
	} else {
		add("ok", "Aucun programme gourmand")
	}
	return ov
}

func plural(n int) string {
	if n > 1 {
		return "s"
	}
	return ""
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	m.sceneRoutes(add)
	m.planRoutes(add)
	add("GET /api/live", func(w http.ResponseWriter, r *http.Request) {
		httpx.JSON(w, m.Overview(r.Context()))
	})
	add("POST /api/live/close", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Names []string `json:"names"`
		}
		if !httpx.Decode(w, r, 8192, &in) {
			return
		}
		n, programs, err := ClosePrograms(r.Context(), in.Names)
		if err != nil {
			httpx.Error(w, http.StatusBadRequest, err.Error())
			return
		}
		httpx.JSON(w, map[string]int{"closed": n, "programs": programs})
	})
	// Enregistrer le titre et la catégorie sur Twitch sans lancer le live (bouton « Enregistrer »).
	add("POST /api/live/channel", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Title  string `json:"title"`
			GameID string `json:"gameId"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		if err := m.deps.Twitch.SetChannel(r.Context(), in.Title, in.GameID); err != nil {
			httpx.Error(w, http.StatusBadGateway, "Twitch : "+err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	// Lancer le live : titre et catégorie Twitch, puis le stream dans OBS.
	add("POST /api/live/start", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Title    string `json:"title"`
			GameID   string `json:"gameId"`
			StartOBS bool   `json:"startObs"`
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		warnings := []string{}
		if strings.TrimSpace(in.Title) != "" || in.GameID != "" {
			if err := m.deps.Twitch.SetChannel(r.Context(), in.Title, in.GameID); err != nil {
				warnings = append(warnings, "Twitch : "+err.Error())
			}
		}
		if in.StartOBS {
			if err := m.obs.Request(r.Context(), "StartStream", nil, nil); err != nil {
				httpx.Error(w, http.StatusBadGateway, err.Error())
				return
			}
		}
		m.deps.Twitch.Wake()
		httpx.JSON(w, map[string]any{"warnings": warnings})
	})
	add("POST /api/live/stop", func(w http.ResponseWriter, r *http.Request) {
		if err := m.obs.Request(r.Context(), "StopStream", nil, nil); err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	add("POST /api/live/test", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			What string `json:"what"` // obs, announce, recap
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		m.mu.Lock()
		s, desc := m.s, m.desc.current(time.Now())
		m.mu.Unlock()
		var err error
		switch in.What {
		case "obs":
			var v struct {
				OBSVersion string `json:"obsVersion"`
			}
			err = m.obs.Request(r.Context(), "GetVersion", nil, &v)
			if err == nil {
				httpx.JSON(w, map[string]string{"message": "OBS " + v.OBSVersion + " répond"})
				return
			}
		case "announce":
			ch, title, game, _ := m.deps.Twitch.ChannelInfo()
			err = sendTest(r.Context(), s.AnnounceWebhook, i18n.T("(essai)")+" "+withDescription(AnnounceMessage(s.AnnounceText, ch, title, game), desc))
		case "recap":
			err = sendTest(r.Context(), s.RecapWebhook, i18n.T("(essai) Le rapport de tes lives arrivera ici."))
		default:
			err = errors.New("essai inconnu")
		}
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, err.Error())
			return
		}
		httpx.JSON(w, map[string]string{"message": "Message envoyé"})
	})
	add("DELETE /api/live/reports/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		m.mu.Lock()
		defer m.mu.Unlock()
		for i, x := range m.reports {
			if x.ID == id {
				m.reports = append(m.reports[:i], m.reports[i+1:]...)
				_ = m.saveLocked()
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		httpx.Error(w, http.StatusNotFound, "rapport introuvable")
	})
	add("PUT /api/live/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			OBSAddr         *string `json:"obsAddr"`
			OBSPassword     *string `json:"obsPassword"` // absent = inchangé, "" = retirer
			Announce        *bool   `json:"announce"`
			AnnounceWebhook *string `json:"announceWebhook"`
			AnnounceText    *string `json:"announceText"`
			Recap           *bool   `json:"recap"`
			RecapWebhook    *string `json:"recapWebhook"`
		}
		if !httpx.Decode(w, r, 8192, &in) {
			return
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		s := m.s
		if in.OBSAddr != nil {
			a := strings.TrimPrefix(strings.TrimSpace(*in.OBSAddr), "ws://")
			if a != "" && !validOBSAddr(a) {
				httpx.Error(w, http.StatusBadRequest, "adresse OBS invalide (par exemple localhost:4455)")
				return
			}
			s.OBSAddr = a
		}
		if in.OBSPassword != nil {
			s.OBSPassword = *in.OBSPassword
		}
		for _, h := range []struct {
			in  *string
			dst *string
		}{{in.AnnounceWebhook, &s.AnnounceWebhook}, {in.RecapWebhook, &s.RecapWebhook}} {
			if h.in == nil {
				continue
			}
			v := strings.TrimSpace(*h.in)
			if v != "" && !alerts.ValidWebhook(v) {
				httpx.Error(w, http.StatusBadRequest, "adresse de webhook Discord invalide (https://discord.com/api/webhooks/…)")
				return
			}
			*h.dst = v
		}
		if in.AnnounceText != nil {
			if len([]rune(*in.AnnounceText)) > 1500 {
				httpx.Error(w, http.StatusBadRequest, "message trop long")
				return
			}
			s.AnnounceText = *in.AnnounceText
		}
		if in.Announce != nil {
			s.Announce = *in.Announce
		}
		if in.Recap != nil {
			s.Recap = *in.Recap
		}
		if (s.Announce && s.AnnounceWebhook == "") || (s.Recap && s.RecapWebhook == "") {
			httpx.Error(w, http.StatusBadRequest, "colle d'abord le webhook du salon Discord")
			return
		}
		obsChanged := s.OBSAddr != m.s.OBSAddr || s.OBSPassword != m.s.OBSPassword
		m.s = s
		if err := m.saveLocked(); err != nil {
			httpx.Error(w, http.StatusInternalServerError, "impossible d'enregistrer")
			return
		}
		if obsChanged {
			m.obs.Configure(s.OBSAddr, s.OBSPassword)
			m.view.Configure(s.OBSAddr, s.OBSPassword)
			m.obsStats, m.obsErr = nil, ""
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func sendTest(ctx context.Context, hook, text string) error {
	if hook == "" {
		return errors.New("aucun webhook réglé")
	}
	return alerts.PostText(ctx, hook, text)
}

// validOBSAddr : OBS tourne sur ce PC ou sur le réseau local (hôte:port, sans chemin).
func validOBSAddr(a string) bool {
	if strings.ContainsAny(a, "/?#@ ") {
		return false
	}
	i := strings.LastIndex(a, ":")
	return i > 0 && i < len(a)-1
}
