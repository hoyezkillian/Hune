package brief

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/httpx"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

// Writer : l'IA branchée par l'utilisateur (celle de HUNE Gaming).
type Writer interface {
	Generate(ctx context.Context, system, prompt string) (string, error)
}

// AI renvoie l'IA à utiliser et le nom de son modèle ; ok = false sans IA.
type AI func() (w Writer, model string, ok bool)

// Settings : rangés dans brief.json avec le dernier brief. Le webhook n'est jamais renvoyé à la page.
type Settings struct {
	Hour           int    `json:"hour"` // heure du brief, 0-23 (8 par défaut)
	Discord        bool   `json:"discord"`
	DiscordWebhook string `json:"discordWebhook"` // salon #recap-live, par exemple
}

type Public struct {
	Hour        int    `json:"hour"`
	Discord     bool   `json:"discord"`
	DiscordHint string `json:"discordHint"` // fin du webhook, pour le reconnaître
	AIReady     bool   `json:"aiReady"`
	DiscordErr  string `json:"discordError"`
}

type file struct {
	Settings Settings `json:"settings"`
	Last     *Brief   `json:"last"`
}

type Module struct {
	path   string
	gather func(context.Context) Facts
	ai     AI

	mu         sync.Mutex
	f          file
	busy       bool
	discordErr string
}

func New(path string, gather func(context.Context) Facts, ai AI) *Module {
	m := &Module{path: path, gather: gather, ai: ai, f: file{Settings: Settings{Hour: 8}}}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, &m.f); err != nil {
			log.Printf("brief.json : %v", err)
		}
	}
	return m
}

func (m *Module) save() error {
	b, _ := json.MarshalIndent(m.f, "", "  ")
	return safefile.Write(m.path, b, 0o600)
}

// Due : faut-il faire le brief du jour ? Oui une fois l'heure passée, s'il n'est pas déjà fait.
func Due(now time.Time, hour int, last *Brief) bool {
	if now.Hour() < hour {
		return false
	}
	return last == nil || last.Date != now.Format("2006-01-02")
}

// Run fait le brief chaque jour à l'heure choisie (ou au démarrage, si l'heure est passée).
func (m *Module) Run(ctx context.Context) {
	select { // laisser les modules faire leur premier relevé
	case <-ctx.Done():
		return
	case <-time.After(45 * time.Second):
	}
	t := time.NewTicker(time.Minute)
	defer t.Stop()
	for {
		m.mu.Lock()
		due := Due(time.Now(), m.f.Settings.Hour, m.f.Last)
		m.mu.Unlock()
		if due {
			if _, err := m.Make(ctx, true); err != nil {
				log.Printf("brief : %v", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

const system = `Tu écris le brief du matin de Hune, le tableau de bord perso d'un streamer Twitch et gamer qui surveille aussi son PC et sa sécurité.
Règles :
- Français, tutoiement, ton énergique et complice, comme un coéquipier qui fait le point avant la journée. Un ou deux émojis au plus.
- Markdown court : une première ligne en gras qui donne le ton, puis 3 à 6 puces, puis une phrase de fin qui motive (live du soir, objectif de jeu…).
- Commence par ce qui demande une action (sécurité, disque, sauvegarde), puis le stream, puis les jeux.
- N'invente rien : utilise uniquement les chiffres fournis. Pas de conseils génériques de sécurité.
- 120 mots maximum.`

// Make fait le brief maintenant. send = l'envoyer aussi sur Discord si c'est réglé.
func (m *Module) Make(ctx context.Context, send bool) (Brief, error) {
	m.mu.Lock()
	if m.busy {
		m.mu.Unlock()
		return Brief{}, errors.New("brief déjà en préparation")
	}
	m.busy = true
	s := m.f.Settings
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		m.busy = false
		m.mu.Unlock()
	}()

	// Fermer la page n'annule pas le brief : il serait gardé toute la journée avec une erreur.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Minute)
	defer cancel()
	f := m.gather(ctx)
	b := Build(f)
	if w, model, ok := m.ai(); ok {
		if l, ok := w.(interface{ OnThisPC() bool }); ok && !l.OnThisPC() {
			f = f.forOnlineAI()
		}
		facts, _ := json.Marshal(f)
		prompt := fmt.Sprintf("Date : %s\nPoints relevés :\n%s\n\nDonnées brutes :\n%s", f.Now.Format("Monday 2 January 2006, 15:04"), Build(f).plain(), facts)
		if txt, err := w.Generate(ctx, i18n.Prompt(system), prompt); err != nil {
			b.AIError = err.Error()
		} else {
			b.AIText, b.Model = strings.TrimSpace(txt), model
		}
	}

	m.mu.Lock()
	m.f.Last = &b
	err := m.save()
	m.mu.Unlock()
	if send && s.Discord && s.DiscordWebhook != "" {
		m.send(ctx, s.DiscordWebhook, b)
	}
	return b, err
}

func (m *Module) send(ctx context.Context, hook string, b Brief) {
	desc := b.AIText
	if desc == "" {
		desc = b.plain()
	}
	title := i18n.T("Brief du ") + frenchDate(b.GeneratedAt.Local())
	err := alerts.Post(ctx, hook, title, desc, 0x8b8a84)
	m.mu.Lock()
	m.discordErr = ""
	if err != nil {
		m.discordErr = err.Error()
	}
	m.mu.Unlock()
}

var days = []string{"dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"}
var months = []string{"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"}

func frenchDate(t time.Time) string {
	if i18n.Lang() == i18n.English {
		return t.Format("Monday, January 2")
	}
	return fmt.Sprintf("%s %d %s", days[t.Weekday()], t.Day(), months[t.Month()-1])
}

func (m *Module) public() Public {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.publicLocked()
}

// Overview : GET /api/brief.
type Overview struct {
	Brief    *Brief `json:"brief"`
	Settings Public `json:"settings"`
	Busy     bool   `json:"busy"`
}

func (m *Module) Routes(add func(string, http.HandlerFunc)) {
	add("GET /api/brief", func(w http.ResponseWriter, r *http.Request) {
		m.mu.Lock()
		ov := Overview{Brief: m.f.Last, Busy: m.busy}
		m.mu.Unlock()
		ov.Settings = m.public()
		httpx.JSON(w, ov)
	})
	// Refaire le brief maintenant (bouton « Actualiser »). discord = l'envoyer aussi.
	add("POST /api/brief", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Discord bool `json:"discord"`
		}
		if !httpx.Decode(w, r, 1024, &in) {
			return
		}
		b, err := m.Make(r.Context(), in.Discord)
		if err != nil && b.Date == "" {
			httpx.Error(w, http.StatusConflict, err.Error())
			return
		}
		httpx.JSON(w, b)
	})
	add("PUT /api/brief/settings", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Hour    *int    `json:"hour"`
			Discord *bool   `json:"discord"`
			Webhook *string `json:"webhook"` // absent = inchangé, "" = retirer
		}
		if !httpx.Decode(w, r, 4096, &in) {
			return
		}
		m.mu.Lock()
		defer m.mu.Unlock()
		s := m.f.Settings
		if in.Hour != nil {
			if *in.Hour < 0 || *in.Hour > 23 {
				httpx.Error(w, http.StatusBadRequest, "heure entre 0 et 23")
				return
			}
			s.Hour = *in.Hour
		}
		if in.Webhook != nil {
			h := strings.TrimSpace(*in.Webhook)
			if h != "" && !alerts.ValidWebhook(h) {
				httpx.Error(w, http.StatusBadRequest, "adresse de webhook Discord invalide (https://discord.com/api/webhooks/…)")
				return
			}
			s.DiscordWebhook = h
		}
		if in.Discord != nil {
			s.Discord = *in.Discord
		}
		if s.Discord && s.DiscordWebhook == "" {
			httpx.Error(w, http.StatusBadRequest, "colle d'abord le webhook du salon Discord")
			return
		}
		m.f.Settings = s
		if err := m.save(); err != nil {
			httpx.Error(w, http.StatusInternalServerError, err.Error())
			return
		}
		httpx.JSON(w, m.publicLocked())
	})
}

// publicLocked : public() quand m.mu est déjà pris.
func (m *Module) publicLocked() Public {
	s := m.f.Settings
	p := Public{Hour: s.Hour, Discord: s.Discord, DiscordErr: m.discordErr}
	if h := s.DiscordWebhook; h != "" {
		p.DiscordHint = "…" + h[max(0, len(h)-4):]
	}
	_, _, p.AIReady = m.ai()
	return p
}
