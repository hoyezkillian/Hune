package gaming

// IA automatique : si Ollama (IA locale gratuite, https://ollama.com) tourne sur ce PC,
// l'agent le trouve tout seul et choisit le meilleur modèle installé. Sans modèle,
// la page propose de télécharger celui qu'on conseille, en un clic.
// C'est le réglage par défaut (« Automatique ») : rien à taper.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/hoyezkillian/hune/agent/internal/env"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// OllamaURL : adresse habituelle d'Ollama (remplaçable par HUNE_OLLAMA_URL).
func OllamaURL() string {
	if u := strings.TrimRight(env.Get("HUNE_OLLAMA_URL"), "/"); u != "" {
		return u
	}
	return "http://localhost:11434"
}

// RecommendedModel : bon en français et à l'aise sur une carte graphique de 8 Go.
const RecommendedModel = "qwen2.5:7b"

// Ordre de préférence quand plusieurs modèles sont installés (début du nom).
var preferred = []string{"qwen2.5:14b", "qwen2.5:7b", "qwen2.5", "qwen3", "llama3.1", "mistral-nemo", "mistral", "gemma3", "gemma2", "llama3.2", "llama3", "phi4", "phi3"}

// PickModel choisit le meilleur modèle de discussion parmi ceux installés.
func PickModel(models []string) string {
	usable := []string{}
	for _, m := range models {
		l := strings.ToLower(m)
		if strings.Contains(l, "embed") || strings.Contains(l, "bge-") || strings.Contains(l, "minilm") {
			continue // modèles qui ne savent pas écrire
		}
		usable = append(usable, m)
	}
	for _, p := range preferred {
		for _, m := range usable {
			if strings.HasPrefix(strings.ToLower(m), p) {
				return m
			}
		}
	}
	if len(usable) > 0 {
		return usable[0]
	}
	return ""
}

// OllamaStatus : ce que la page voit de l'IA automatique.
type OllamaStatus struct {
	Running  bool     `json:"running"`
	Models   []string `json:"models"`
	Model    string   `json:"model"` // modèle choisi, "" si aucun
	Pulling  string   `json:"pulling"`
	Progress float64  `json:"progress"` // 0-100 pendant un téléchargement
	Error    string   `json:"error"`
}

type ollama struct {
	base string
	http *http.Client

	mu      sync.Mutex
	st      OllamaStatus
	checked time.Time
	asking  bool // une relecture de fond est en cours (Last)
}

func newOllama() *ollama {
	return &ollama{base: OllamaURL(), http: &http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{
		// Sous Windows, une porte fermée sur ce PC met 2 s à le dire (l'appel est refait plusieurs fois).
		// Ouverte, elle répond tout de suite : inutile d'attendre plus.
		DialContext: (&net.Dialer{Timeout: time.Second}).DialContext,
	}}, st: OllamaStatus{Models: []string{}}}
}

// Status relit Ollama au plus toutes les 15 s (la page et le brief l'appellent souvent), et plus vite
// s'il était éteint : la personne vient peut-être de l'installer.
func (o *ollama) Status(ctx context.Context) OllamaStatus {
	o.mu.Lock()
	keep := 15 * time.Second
	if !o.st.Running {
		keep = 3 * time.Second
	}
	fresh := time.Since(o.checked) < keep
	st := o.st
	o.mu.Unlock()
	if fresh {
		return st
	}
	// La réponse est gardée pour tout le monde : une page fermée pendant la vérification
	// ne doit pas faire croire qu'Ollama est éteint. Le délai de o.http (2 s) reste.
	models, err := o.list(context.WithoutCancel(ctx))
	o.mu.Lock()
	defer o.mu.Unlock()
	o.checked = time.Now()
	o.st.Running = err == nil
	o.st.Models = models
	o.st.Model = PickModel(models)
	return o.st
}

// Last donne le dernier état connu sans jamais attendre Ollama, et le relit derrière s'il a vieilli :
// pour l'affichage d'une page. Pour se servir de l'IA, passer par Status.
func (o *ollama) Last() OllamaStatus {
	o.mu.Lock()
	defer o.mu.Unlock()
	if !o.asking && time.Since(o.checked) >= 15*time.Second {
		o.asking = true
		go func() {
			o.Status(context.Background())
			o.mu.Lock()
			o.asking = false
			o.mu.Unlock()
		}()
	}
	return o.st
}

func (o *ollama) list(ctx context.Context) ([]string, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, o.base+"/api/tags", nil)
	res, err := o.http.Do(req)
	if err != nil {
		return []string{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return []string{}, fmt.Errorf("Ollama a répondu %d", res.StatusCode)
	}
	var body struct {
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return []string{}, err
	}
	out := []string{}
	for _, m := range body.Models {
		out = append(out, m.Name)
	}
	return out, nil
}

// Pull télécharge un modèle en tâche de fond ; la progression se lit dans Status.
func (o *ollama) Pull(model string) error {
	o.mu.Lock()
	if o.st.Pulling != "" {
		o.mu.Unlock()
		return errors.New("un téléchargement est déjà en cours")
	}
	o.st.Pulling, o.st.Progress, o.st.Error = model, 0, ""
	o.mu.Unlock()
	go func() {
		err := o.pull(model)
		o.mu.Lock()
		o.st.Pulling, o.checked = "", time.Time{} // relire la liste des modèles
		if err != nil {
			o.st.Error = err.Error()
		}
		o.mu.Unlock()
	}()
	return nil
}

func (o *ollama) pull(model string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	body, _ := json.Marshal(map[string]any{"model": model, "stream": true})
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, o.base+"/api/pull", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	res, err := (&http.Client{}).Do(req) // pas de délai global : quelques Go à télécharger
	if err != nil {
		return errors.New("Ollama injoignable : est-il lancé ?")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("Ollama a refusé le téléchargement (%d)", res.StatusCode)
	}
	sc := bufio.NewScanner(res.Body)
	for sc.Scan() {
		var line struct {
			Status    string `json:"status"`
			Total     int64  `json:"total"`
			Completed int64  `json:"completed"`
			Error     string `json:"error"`
		}
		if json.Unmarshal(sc.Bytes(), &line) != nil {
			continue
		}
		if line.Error != "" {
			return errors.New("Ollama : " + line.Error)
		}
		if line.Total > 0 {
			o.mu.Lock()
			o.st.Progress = float64(line.Completed*1000/line.Total) / 10
			o.mu.Unlock()
		}
		if line.Status == "success" {
			return nil
		}
	}
	if err := sc.Err(); err != nil {
		return errors.New("téléchargement interrompu")
	}
	return nil
}

// effectiveAI : l'IA réglée ; en « Automatique », Ollama s'il tourne avec un modèle.
func (m *Module) effectiveAI(ctx context.Context) AISettings {
	m.mu.Lock()
	a := m.s.AI
	m.mu.Unlock()
	if a.Kind != "" {
		return a
	}
	return m.autoAI(a, m.ollama.Status(ctx))
}

func (m *Module) autoAI(a AISettings, st OllamaStatus) AISettings {
	if st.Running && st.Model != "" {
		return AISettings{Kind: "openai", BaseURL: m.ollama.base + "/v1", Model: st.Model}
	}
	return a
}
