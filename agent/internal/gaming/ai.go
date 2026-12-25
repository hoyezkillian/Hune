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
//   - "openrouter", "groq", "mistral" : IA en ligne, les deux premières gratuites (online.go)
//   - "claude-code" : le Claude Code de ce PC, usage personnel (claudecode.go)
//   - "openai"    : tout service qui parle le format OpenAI /chat/completions :
//                   OpenAI, Mistral, Groq, OpenRouter… ou une IA locale gratuite
//                   (Ollama : http://localhost:11434/v1, LM Studio : http://localhost:1234/v1)
// La clé reste dans gaming.json sur ta machine et n'est jamais renvoyée à la page.

type AISettings struct {
	Kind    string `json:"kind"`    // "" (automatique : Ollama s'il tourne), "anthropic", "openrouter", "groq", "mistral", "claude-code", "openai" ou "off"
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
	case "openrouter", "groq", "mistral":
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
	case "openrouter", "groq", "mistral":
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
	if effort := onlineAIs[a.Kind].Effort; effort != "" {
		payload["reasoning_effort"] = effort
	}
	if more := onlineAIs[a.Kind].Backups; len(more) > 0 {
		delete(payload, "model")
		payload["models"] = append([]string{a.Model}, more...)
	}
	body, _ := json.Marshal(payload)
	res, err := a.post(ctx, body)
	if err != nil {
		return "", err
	}
	// Limite « par minute » : le service dit combien de secondes attendre. Si c'est court, un seul nouvel essai.
	if wait := shortWait(res); wait > 0 {
		res.Body.Close()
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(wait):
		}
		if res, err = a.post(ctx, body); err != nil {
			return "", err
		}
	}
	// Un modèle gratuit retiré fait refuser toute la liste : on laisse alors le service choisir.
	if more := onlineAIs[a.Kind].Backups; len(more) > 0 && (res.StatusCode == 400 || res.StatusCode == 404) {
		res.Body.Close()
		delete(payload, "models")
		payload["model"] = more[len(more)-1]
		body, _ = json.Marshal(payload)
		if res, err = a.post(ctx, body); err != nil {
			return "", err
		}
	}
	defer res.Body.Close()
	if online, ok := onlineAIs[a.Kind]; ok && res.StatusCode != http.StatusOK {
		return "", online.explain(res, a.Model)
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
	if err := json.NewDecoder(res.Body).Decode(&r); err != nil || len(r.Choices) == 0 || strings.TrimSpace(r.Choices[0].Message.Content) == "" {
		return "", errors.New("réponse de l'IA illisible")
	}
	return r.Choices[0].Message.Content, nil
}

func (a AISettings) post(ctx context.Context, body []byte) (*http.Response, error) {
	url := strings.TrimRight(a.BaseURL, "/") + "/chat/completions"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return nil, errors.New("adresse de l'IA invalide")
	}
	req.Header.Set("Content-Type", "application/json")
	// Certains services refusent les programmes qui ne disent pas leur nom.
	req.Header.Set("User-Agent", "Hune")
	if a.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+a.APIKey)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		if online, ok := onlineAIs[a.Kind]; ok {
			return nil, fmt.Errorf("%s injoignable : vérifie ta connexion Internet", online.Name)
		}
		return nil, fmt.Errorf("IA injoignable à %s (est-elle lancée ?)", a.BaseURL)
	}
	return res, nil
}

// AI : l'IA réglée, pour les autres modules (brief du matin). ok = false sans IA.
func (m *Module) AI() (a AISettings, model string, ok bool) {
	a = m.effectiveAI(context.Background())
	return a, a.UsedModel(), a.Ready()
}
