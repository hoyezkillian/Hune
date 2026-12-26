package gaming

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// IA en ligne : chacun crée son compte et colle sa propre clé. La page ne propose qu'OpenRouter
// (modèles « :free », 50 demandes par jour) ; Groq et Mistral restent pour les clés déjà enregistrées. Mistral n'en a plus pour l'API :
// sans crédits, une clé valable reçoit un refus 402 (docs.mistral.ai/admin/billing-usage/usage-limits).
// Relu le 25 déc. 2026.
// L'adresse et le modèle sont fixés ici, pour n'avoir que la clé à donner, et pour
// qu'une clé Mistral ne puisse jamais partir ailleurs que chez Mistral.
//
// Gemini n'y est pas, exprès : les conditions de Google (ai.google.dev/gemini-api/terms)
// exigent l'offre payante pour une appli proposée à des utilisateurs en Europe.
type onlineAI struct {
	Name    string
	BaseURL string
	Model   string
	Effort  string // réglage « reasoning_effort », vide = ne pas l'envoyer
	// Modèles à essayer ensuite si le premier manque (OpenRouter seulement, 3 en tout)
	Backups  []string
	KeyStart string // début d'une clé de ce service, pour aider à voir une mauvaise clé
	KeySite  string // où en créer une ; les deux vides = service qui n'est plus proposé
	Paid     bool   // pas d'offre gratuite
}

var onlineAIs = map[string]onlineAI{
	// Le dernier choix prend n'importe quel modèle gratuit du moment : ils changent souvent.
	"openrouter": {
		Name: "OpenRouter", BaseURL: "https://openrouter.ai/api/v1", Model: "google/gemma-4-31b-it:free",
		Backups:  []string{"google/gemma-4-26b-a4b-it:free", "openrouter/free"},
		KeyStart: "sk-or-", KeySite: "openrouter.ai/settings/keys",
	},
	"mistral": {Name: "Mistral", BaseURL: "https://api.mistral.ai/v1", Model: "mistral-small-latest", Paid: true},
	// Effort bas : l'offre gratuite de Groq compte aussi les mots de réflexion.
	"groq": {Name: "Groq", BaseURL: "https://api.groq.com/openai/v1", Model: "openai/gpt-oss-120b", Effort: "low"},
}

// UsedModel : le modèle à afficher, y compris quand l'utilisateur n'en a pas choisi.
func (a AISettings) UsedModel() string {
	if a.Kind == claudeCodeKind {
		return "Claude"
	}
	if a.Model != "" {
		return a.Model
	}
	if a.Kind == "anthropic" {
		return DefaultClaudeModel
	}
	return onlineAIs[a.Kind].Model
}

// keepsKey : la clé déjà rangée sert-elle encore après ce changement ? Seulement si elle
// repart au même endroit : jamais la clé d'un service envoyée à un autre.
func (a AISettings) keepsKey(kind, baseURL string) bool {
	if a.Kind != kind {
		return false
	}
	return kind != "openai" || strings.TrimRight(a.BaseURL, "/") == strings.TrimRight(baseURL, "/")
}

// cleanKey retire ce qui se glisse dans une clé copiée : espaces, retours à la ligne,
// guillemets, « Bearer » et caractères invisibles. Une clé n'a que des caractères simples.
func cleanKey(key string) string {
	key = strings.TrimSpace(key)
	if len(key) > 7 && strings.EqualFold(key[:7], "bearer ") {
		key = key[7:]
	}
	return strings.Map(func(r rune) rune {
		if r <= ' ' || r > '~' || r == '"' || r == '\'' || r == '`' {
			return -1
		}
		return r
	}, key)
}

const longestWait = 20 * time.Second

// shortWait : combien attendre avant de redemander, 0 = ne pas redemander.
func shortWait(res *http.Response) time.Duration {
	if res.StatusCode != http.StatusTooManyRequests {
		return 0
	}
	s, err := strconv.ParseFloat(res.Header.Get("Retry-After"), 64)
	if wait := time.Duration(s * float64(time.Second)); err == nil && wait > 0 && wait <= longestWait {
		return wait
	}
	return 0
}

// explain dit pourquoi le service a refusé, et quoi faire.
func (o onlineAI) explain(res *http.Response, model string) error {
	b, _ := io.ReadAll(io.LimitReader(res.Body, 16<<10))
	said := strings.ToLower(string(b))
	switch code := res.StatusCode; {
	case code == 401:
		if o.KeyStart != "" {
			return fmt.Errorf("clé %s refusée : vérifie qu'elle commence par %s et qu'elle est entière, ou crée-en une nouvelle sur %s, puis colle-la dans Hune", o.Name, o.KeyStart, o.KeySite)
		}
		return fmt.Errorf("clé %s refusée : choisis plutôt une IA gratuite dans HUNE Gaming, « Réglages »", o.Name)
	case code == 402 && !o.Paid:
		return fmt.Errorf("ton compte %s a un solde négatif : regarde tes crédits sur leur site", o.Name)
	case code == 402 || res.Header.Get("X-Ratelimit-Limit-Req-Minute") == "0": // 0 par minute : Mistral, compte sans crédits
		return fmt.Errorf("ta clé %s est bonne, mais ton compte n'a pas de crédits : %s fait payer les applis comme Hune. Ajoute des crédits chez eux, ou choisis une IA gratuite dans HUNE Gaming, « Réglages »", o.Name, o.Name)
	case code == 403 && !json.Valid(b): // la protection du site répond, pas le service
		return fmt.Errorf("%s bloque ta connexion, ta clé n'est pas en cause : coupe ton VPN si tu en as un, puis réessaie", o.Name)
	case code == 403:
		return fmt.Errorf("ton compte %s n'a pas accès au modèle « %s » : autorise-le dans les réglages de ton compte", o.Name, model)
	case code == 404 && strings.Contains(said, "data policy"): // réglage de confidentialité d'OpenRouter
		return fmt.Errorf("ton compte %s bloque les IA gratuites : autorise-les sur openrouter.ai/settings/privacy, puis réessaie", o.Name)
	case code == 404:
		return fmt.Errorf("%s ne propose plus le modèle « %s » : mets Hune à jour", o.Name, model)
	case code == 413:
		return fmt.Errorf("demande trop longue pour l'offre gratuite de %s : raccourcis-la, ou coche moins de sources", o.Name)
	case code == 429 && (strings.Contains(said, "per day") || strings.Contains(said, "per-day")):
		return fmt.Errorf("limite du jour atteinte chez %s : réessaie demain", o.Name)
	case code == 429:
		return fmt.Errorf("trop de demandes d'un coup pour %s : réessaie dans une minute", o.Name)
	case code >= 500:
		return fmt.Errorf("%s est en panne ou surchargé : réessaie dans quelques minutes", o.Name)
	}
	return fmt.Errorf("%s a refusé la demande (erreur %d) : réessaie, ou mets Hune à jour", o.Name, res.StatusCode)
}
