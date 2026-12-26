package gaming

// « Mon Claude » : Hune pose sa question au Claude Code installé sur ce PC, comme on le
// ferait dans un terminal (claude -p). Usage personnel seulement.
//
// Anthropic ne permet pas à une appli distribuée de proposer à ses utilisateurs leur
// abonnement Claude (code.claude.com/docs/en/legal-and-compliance). Ce choix est donc
// absent de Hune tant qu'on ne l'a pas activé soi-même avec HUNE_CLAUDE_CODE=1 : ne pas
// le proposer à tout le monde sans l'accord d'Anthropic.
//
// Hune ne lit et ne garde aucun identifiant Claude : la connexion reste dans Claude Code.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/env"
)

const claudeCodeKind = "claude-code"

// ClaudeCodeStatus : ce que la page voit du Claude Code de ce PC.
type ClaudeCodeStatus struct {
	Allowed   bool   `json:"allowed"` // activé par HUNE_CLAUDE_CODE=1
	Installed bool   `json:"installed"`
	LoggedIn  bool   `json:"loggedIn"`
	Auth      string `json:"auth"` // "claude.ai" = abonnement ; "api_key"… = facturé à l'usage
}

func claudeCodeAllowed() bool { return env.Get("HUNE_CLAUDE_CODE") == "1" }

// findClaude cherche Claude Code dans le PATH, puis là où son installateur le range
// (Hune lancé avec Windows peut avoir un PATH plus ancien que l'installation).
func findClaude() string {
	if p, err := exec.LookPath("claude"); err == nil {
		return p
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	name := "claude"
	if runtime.GOOS == "windows" {
		name = "claude.exe"
	}
	p := filepath.Join(home, ".local", "bin", name)
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p
	}
	return ""
}

type claudeCode struct {
	mu      sync.Mutex
	st      ClaudeCodeStatus
	checked time.Time

	lastMu sync.Mutex // à part : mu reste pris pendant que Claude Code répond
	last   ClaudeCodeStatus
	asking bool
}

// Last : le dernier état connu, sans attendre (Claude Code met une seconde ou deux à répondre).
func (c *claudeCode) Last() ClaudeCodeStatus {
	if !claudeCodeAllowed() {
		return ClaudeCodeStatus{}
	}
	c.lastMu.Lock()
	defer c.lastMu.Unlock()
	if !c.asking {
		c.asking = true
		go func() {
			st := c.Status(context.Background())
			c.lastMu.Lock()
			c.last, c.asking = st, false
			c.lastMu.Unlock()
		}()
	}
	return c.last
}

// Status demande à Claude Code s'il est connecté, au plus une fois par minute.
func (c *claudeCode) Status(ctx context.Context) ClaudeCodeStatus {
	if !claudeCodeAllowed() {
		return ClaudeCodeStatus{}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if time.Since(c.checked) < time.Minute {
		return c.st
	}
	st := ClaudeCodeStatus{Allowed: true}
	if bin := findClaude(); bin != "" {
		st.Installed = true
		ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second) // page fermée : on garde quand même la réponse
		defer cancel()
		out, _ := command(ctx, bin, "auth", "status").Output() // code 1 = pas connecté, la réponse reste lisible
		var r struct {
			LoggedIn   bool   `json:"loggedIn"`
			AuthMethod string `json:"authMethod"`
		}
		if json.Unmarshal(out, &r) == nil {
			st.LoggedIn, st.Auth = r.LoggedIn, r.AuthMethod
		}
	}
	c.st, c.checked = st, time.Now()
	return st
}

// claudeCodeArgs : une simple question-réponse. Aucun outil (donc ni fichier ni commande,
// même si une source web tente de le demander), aucun réglage personnel, rien de gardé.
func claudeCodeArgs(systemFile string) []string {
	return []string{"-p", "--output-format", "json", "--tools=", "--strict-mcp-config", "--safe-mode",
		"--disable-slash-commands", "--no-session-persistence", "--system-prompt-file", systemFile}
}

func (a AISettings) claudeCode(ctx context.Context, system, prompt string) (string, error) {
	if !claudeCodeAllowed() {
		return "", errors.New("Claude Code n'est pas activé dans Hune sur ce PC")
	}
	bin := findClaude()
	if bin == "" {
		return "", errors.New("Claude Code est introuvable sur ce PC")
	}
	dir, err := os.MkdirTemp("", "hune-claude-") // dossier vide : aucun projet à lire
	if err != nil {
		return "", errors.New("impossible de préparer la demande à Claude")
	}
	defer os.RemoveAll(dir)
	// Les textes passent par un fichier et par l'entrée, jamais par la ligne de commande :
	// pas de guillemets à protéger, et rien de visible dans la liste des programmes.
	systemFile := filepath.Join(dir, "system.txt")
	if err := os.WriteFile(systemFile, []byte(system), 0o600); err != nil {
		return "", errors.New("impossible de préparer la demande à Claude")
	}
	cmd := command(ctx, bin, claudeCodeArgs(systemFile)...)
	cmd.Dir = dir
	cmd.Stdin = strings.NewReader(prompt)
	cmd.WaitDelay = 5 * time.Second
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	runErr := cmd.Run()
	if ctx.Err() != nil {
		return "", errors.New("Claude a mis trop de temps à répondre")
	}
	text, err := parseClaudeCode(stdout.Bytes())
	if err != nil && runErr != nil && stderr.Len() > 0 {
		log.Printf("Claude Code : %v : %s", runErr, clip(strings.TrimSpace(stderr.String()), 300))
	}
	return text, err
}

// parseClaudeCode lit la réponse JSON. En cas d'échec, « result » contient l'erreur :
// il ne doit jamais passer pour une réponse de Claude.
func parseClaudeCode(out []byte) (string, error) {
	var r struct {
		IsError bool   `json:"is_error"`
		Result  string `json:"result"`
	}
	if err := json.Unmarshal(out, &r); err != nil {
		return "", errors.New("Claude Code n'a pas répondu : mets-le à jour (claude update), puis réessaie")
	}
	if r.IsError {
		l := strings.ToLower(r.Result)
		switch {
		case strings.Contains(l, "/login"):
			return "", errors.New("Claude Code n'est pas connecté : ouvre-le, tape /login, puis réessaie")
		case strings.Contains(l, "limit"):
			return "", errors.New("limite de ton abonnement Claude atteinte, réessaie plus tard")
		}
		return "", errors.New("Claude Code a renvoyé une erreur, réessaie plus tard")
	}
	if strings.TrimSpace(r.Result) == "" {
		return "", errors.New("Claude n'a rien répondu")
	}
	return r.Result, nil
}
