package gaming

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

// L'IA est « à brancher » : chacun met la sienne.
//   - "anthropic" : Claude, avec une clé de console.anthropic.com
//   - "mistral", "groq" : IA en ligne avec une offre gratuite (online.go)
//   - "claude-code" : le Claude Code de ce PC, usage personnel (claudecode.go)
//   - "openai"    : tout service qui parle le format OpenAI /chat/completions :
//                   OpenAI, Mistral, Groq, OpenRouter… ou une IA locale gratuite
//                   (Ollama : http://localhost:11434/v1, LM Studio : http://localhost:1234/v1)
// La clé reste dans gaming.json sur ta machine et n'est jamais renvoyée à la page.

type AISettings struct {
	Kind    string `json:"kind"`    // "" (automatique : Ollama s'il tourne), "anthropic", "mistral", "groq", "claude-code", "openai" ou "off"
	BaseURL string `json:"baseUrl"` // pour "openai"
	APIKey  string `json:"apiKey"`
	Model   string `json:"model"`
}

// DefaultClaudeModel : modèle utilisé si aucun n'est précisé pour Claude.
const DefaultClaudeModel = "claude-opus-5-5"

func (a AISettings) Ready() bool {
	switch a.Kind {
	case "anthropic":
		return a.APIKey != ""
	case "openai":
		return a.BaseURL != "" && a.Model != ""
	case "mistral", "groq":
		return a.APIKey != ""
	case claudeCodeKind:
		return claudeCodeAllowed() && findClaude() != ""
	}
	return false
}

// OnThisPC : l'IA tourne sur cette machine, rien ne part sur Internet.
func (a AISettings) OnThisPC() bool {
	u, err := url.Parse(a.BaseURL)
	if a.Kind != "openai" || err != nil {
		return false
	}
	ip := net.ParseIP(u.Hostname())
	return u.Hostname() == "localhost" || (ip != nil && ip.IsLoopback())
}

// Generate envoie la consigne et la demande, et renvoie le texte produit.
func (a AISettings) Generate(ctx context.Context, system, prompt string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute) // un tuto détaillé peut prendre du temps
	defer cancel()
	switch a.Kind {
	case "anthropic":
		return a.claude(ctx, system, prompt)
	case "openai":
		return a.openAI(ctx, system, prompt)
	case "mistral", "groq":
		p := onlineAIs[a.Kind]
		a.BaseURL, a.Model = p.BaseURL, a.UsedModel()
		return a.openAI(ctx, system, prompt)
	case claudeCodeKind:
		return a.claudeCode(ctx, system, prompt)
	}
	return "", errors.New("aucune IA trouvée : installe Ollama (ollama.com) ou règle une IA dans les paramètres de HUNE Gaming")
}

func (a AISettings) claude(ctx context.Context, system, prompt string) (string, error) {
	model := a.Model
	if model == "" {
		model = DefaultClaudeModel
	}
	client := anthropic.NewClient(option.WithAPIKey(a.APIKey))
	params := anthropic.BetaMessageNewParams{
		Model:     anthropic.Model(model),
		MaxTokens: 16000,
		System:    []anthropic.BetaTextBlockParam{{Text: system}},
		Messages:  []anthropic.BetaMessageParam{anthropic.NewBetaUserMessage(anthropic.NewBetaTextBlock(prompt))},
	}
	if model == DefaultClaudeModel {
		// Si Claude refuse une demande (filtres de sécurité), l'API la confie à un autre modèle.
		params.Betas = []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01}
		params.Fallbacks = anthropic.BetaFallbacksParamOfDefault()
	}
	resp, err := client.Beta.Messages.New(ctx, params)
	if err != nil {
		var apiErr *anthropic.Error
		if errors.As(err, &apiErr) {
			switch apiErr.StatusCode {
			case 401, 403:
				return "", errors.New("clé Anthropic refusée")
			case 429:
				return "", errors.New("limite d'utilisation de l'API Anthropic atteinte, réessaie plus tard")
			case 404:
				return "", fmt.Errorf("modèle « %s » inconnu", model)
			}
			return "", fmt.Errorf("Anthropic a répondu %d", apiErr.StatusCode)
		}
		return "", errors.New("Anthropic injoignable (connexion Internet ?)")
	}
	if resp.StopReason == anthropic.BetaStopReasonRefusal {
		return "", errors.New("Claude a refusé cette demande")
	}
	var out strings.Builder
	for _, block := range resp.Content {
		if t, ok := block.AsAny().(anthropic.BetaTextBlock); ok {
			out.WriteString(t.Text)
		}
	}
	return out.String(), nil
}

func (a AISettings) openAI(ctx context.Context, system, prompt string) (string, error) {
	payload := map[string]any{
		"model": a.Model,
		"messages": []map[string]string{
			{"role": "system", "content": system},
			{"role": "user", "content": prompt},
		},
	}
	online, isOnline := onlineAIs[a.Kind]
	if online.Effort != "" {
		payload["reasoning_effort"] = online.Effort
	}
	body, _ := json.Marshal(payload)
	url := strings.TrimRight(a.BaseURL, "/") + "/chat/completions"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return "", errors.New("adresse de l'IA invalide")
	}
	req.Header.Set("Content-Type", "application/json")
	if a.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+a.APIKey)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("IA injoignable à %s (est-elle lancée ?)", a.BaseURL)
	}
	defer res.Body.Close()
	if isOnline {
		switch res.StatusCode {
		case 401, 403:
			return "", fmt.Errorf("clé %s refusée : copie-la à nouveau depuis ton compte", online.Name)
		case 404:
			return "", fmt.Errorf("%s ne propose plus le modèle « %s » : mets Hune à jour", online.Name, a.Model)
		case 413:
			return "", fmt.Errorf("demande trop longue pour l'offre gratuite de %s : coche moins de sources", online.Name)
		case 429:
			return "", fmt.Errorf("limite gratuite de %s atteinte : réessaie dans une minute, ou demain", online.Name)
		}
	}
	switch res.StatusCode {
	case 200:
	case 404:
		return "", fmt.Errorf("modèle « %s » introuvable sur %s : vérifie son nom (dans PowerShell : ollama list) ou passe l'IA en « Automatique »", a.Model, a.BaseURL)
	case 401, 403:
		return "", errors.New("clé de l'IA refusée")
	default:
		return "", fmt.Errorf("l'IA a répondu %d (clé, modèle ou adresse à vérifier)", res.StatusCode)
	}
	var r struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.NewDecoder(res.Body).Decode(&r); err != nil || len(r.Choices) == 0 {
		return "", errors.New("réponse de l'IA illisible")
	}
	return r.Choices[0].Message.Content, nil
}

// AI : l'IA réglée, pour les autres modules (brief du matin). ok = false sans IA.
func (m *Module) AI() (a AISettings, model string, ok bool) {
	a = m.effectiveAI(context.Background())
	return a, a.UsedModel(), a.Ready()
}
