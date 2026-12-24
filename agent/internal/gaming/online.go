package gaming

import "strings"

// IA en ligne avec une offre gratuite : chacun crée son compte et colle sa propre clé.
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
}

var onlineAIs = map[string]onlineAI{
	"mistral": {Name: "Mistral", BaseURL: "https://api.mistral.ai/v1", Model: "mistral-small-latest"},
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
