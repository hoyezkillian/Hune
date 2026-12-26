package live

// Brancher OBS sans rien recopier : OBS range le port et le mot de passe de son serveur
// WebSocket dans un fichier du PC. Au clic sur « Brancher OBS », Hune le lit, et active
// le serveur s'il ne l'est pas encore.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/shirou/gopsutil/v4/process"

	"github.com/hoyezkillian/hune/agent/internal/safefile"
)

var errNoOBS = errors.New("OBS introuvable sur ce PC : installe-le depuis obsproject.com, puis réessaie")

func obsConfigPath() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "obs-studio", "plugin_config", "obs-websocket", "config.json")
}

func obsRunning(ctx context.Context) bool {
	list, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return false
	}
	for _, p := range list {
		name, _ := p.NameWithContext(ctx)
		switch strings.ToLower(name) {
		case "obs64.exe", "obs32.exe", "obs.exe", "obs":
			return true
		}
	}
	return false
}

// localOBS rend l'adresse et le mot de passe du serveur d'OBS. OBS ne relit son fichier qu'au
// démarrage et le réécrit en marche : on n'active le serveur que s'il est fermé.
func localOBS(path string, running bool) (addr, password string, err error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return "", "", errors.New("réglages d’OBS introuvables sur ce PC : installe une version récente d’OBS, ouvre-la une fois, puis réessaie")
	}
	cfg, err := decodeSettings(b)
	if err != nil {
		return "", "", errors.New("réglages d’OBS illisibles : branche-le à la main")
	}
	password, _ = cfg["server_password"].(string)
	authRequired, _ := cfg["auth_required"].(bool)
	if enabled, _ := cfg["server_enabled"].(bool); !enabled {
		if running {
			return "", "", errors.New("ferme OBS, puis clique sur « Lancer OBS » : Hune ne peut activer la liaison que quand OBS est fermé")
		}
		if password == "" {
			raw := make([]byte, 12)
			_, _ = rand.Read(raw)
			password = hex.EncodeToString(raw)
		}
		authRequired = true
		cfg["server_enabled"], cfg["auth_required"], cfg["server_password"] = true, true, password
		out, _ := json.MarshalIndent(cfg, "", "    ")
		if err := safefile.Write(path, out, 0o600); err != nil {
			return "", "", errors.New("impossible d’activer le serveur d’OBS : branche-le à la main")
		}
	}
	if !authRequired {
		password = ""
	}
	port := "4455"
	if p, ok := cfg["server_port"].(json.Number); ok {
		port = p.String()
	}
	return fmt.Sprintf("127.0.0.1:%s", port), password, nil
}
