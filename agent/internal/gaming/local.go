package gaming

import (
	"github.com/hoyezkillian/hune/agent/internal/env"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Lecture de Steam installé sur ce PC : aucun compte ni clé nécessaire.
// - loginusers.vdf      : comptes connectés sur ce PC (pseudo, SteamID)
// - libraryfolders.vdf  : dossiers de bibliothèque (C:\…\Steam, D:\SteamLibrary…)
// - appmanifest_*.acf   : un fichier par jeu installé (nom, taille)
// - localconfig.vdf     : par compte, temps de jeu et dernière partie de chaque jeu

// steamID64 = accountID + cette constante (format des identifiants Steam).
const steamID64Base = 76561197960265728

type SteamUser struct {
	SteamID     string `json:"steamId"`
	PersonaName string `json:"personaName"`
	AccountName string `json:"accountName"`
	MostRecent  bool   `json:"mostRecent"`
	lastLogin   int64  // champ Timestamp de loginusers.vdf
}

// Game : un jeu de la bibliothèque, fusion des sources locales et de l'API Steam.
type Game struct {
	AppID           int        `json:"appId"`
	Name            string     `json:"name"`
	Installed       bool       `json:"installed"`
	SizeBytes       int64      `json:"sizeBytes"`
	PlaytimeMinutes int        `json:"playtimeMinutes"`
	Playtime2Weeks  int        `json:"playtime2WeeksMinutes"`
	LastPlayed      *time.Time `json:"lastPlayed"`
	HeaderURL       string     `json:"headerUrl"`

	// Durée d'une partie, pour « À quoi je joue ce soir ? » (tonight.go). 0 = inconnue.
	TypicalMinutes int    `json:"typicalMinutes"`
	TypicalFrom    string `json:"typicalFrom"` // "sessions" (tes parties) ou "genre"
	NotAGame       bool   `json:"notAGame"`    // logiciel acheté sur Steam (Wallpaper Engine…)

	installDir string // dossier du jeu sur le disque, pour reconnaître son processus
}

// LocalSteam : ce qu'on a trouvé sur le disque.
type LocalSteam struct {
	Found bool        `json:"found"`
	Path  string      `json:"path"`
	Users []SteamUser `json:"users"`
	games map[int]*Game
}

// FindSteam renvoie le dossier d'installation de Steam, ou "" s'il est introuvable.
func FindSteam() string {
	var candidates []string
	if p := env.Get("HUNE_STEAM_PATH"); p != "" {
		candidates = append(candidates, p)
	}
	candidates = append(candidates, steamPathFromSystem()...) // registre Windows
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "windows":
		candidates = append(candidates, `C:\Program Files (x86)\Steam`, `C:\Program Files\Steam`)
	case "darwin":
		candidates = append(candidates, filepath.Join(home, "Library", "Application Support", "Steam"))
	default:
		candidates = append(candidates, filepath.Join(home, ".steam", "steam"), filepath.Join(home, ".local", "share", "Steam"),
			filepath.Join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam"))
	}
	for _, c := range candidates {
		if st, err := os.Stat(filepath.Join(c, "steamapps")); err == nil && st.IsDir() {
			return c
		}
	}
	return ""
}

func readVDF(path string) KV {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	kv, err := ParseVDF(string(b))
	if err != nil {
		return nil
	}
	return kv
}

// ReadLocal lit tout ce que Steam garde sur le disque. steamID choisit le compte
// (vide = le dernier connecté).
func ReadLocal(root, steamID string) LocalSteam {
	ls := LocalSteam{Path: root, Users: []SteamUser{}, games: map[int]*Game{}}
	if root == "" {
		return ls
	}
	ls.Found = true

	if users := readVDF(filepath.Join(root, "config", "loginusers.vdf")).Block("users"); users != nil {
		for id, v := range users {
			u, _ := v.(KV)
			ts, _ := strconv.ParseInt(u.Str("Timestamp"), 10, 64)
			ls.Users = append(ls.Users, SteamUser{SteamID: id, PersonaName: u.Str("PersonaName"), AccountName: u.Str("AccountName"), MostRecent: u.Str("MostRecent") == "1", lastLogin: ts})
		}
		// le compte « MostRecent » d'abord, sinon la dernière connexion
		sort.Slice(ls.Users, func(i, j int) bool {
			a, b := ls.Users[i], ls.Users[j]
			if a.MostRecent != b.MostRecent {
				return a.MostRecent
			}
			return a.lastLogin > b.lastLogin
		})
	}

	// Jeux installés, dans chaque dossier de bibliothèque
	libs := []string{root}
	if lf := readVDF(filepath.Join(root, "steamapps", "libraryfolders.vdf")).Block("libraryfolders"); lf != nil {
		for _, v := range lf {
			if b, ok := v.(KV); ok && b.Str("path") != "" {
				libs = append(libs, b.Str("path"))
			}
		}
	}
	seen := map[string]bool{}
	for _, lib := range libs {
		key := strings.ToLower(filepath.Clean(lib))
		if seen[key] {
			continue
		}
		seen[key] = true
		files, _ := filepath.Glob(filepath.Join(lib, "steamapps", "appmanifest_*.acf"))
		for _, f := range files {
			st := readVDF(f).Block("AppState")
			id, err := strconv.Atoi(st.Str("appid"))
			if err != nil || isTool(id, st.Str("name")) {
				continue
			}
			size, _ := strconv.ParseInt(st.Str("SizeOnDisk"), 10, 64)
			g := ls.game(id)
			g.Name, g.Installed, g.SizeBytes = st.Str("name"), true, size
			if dir := st.Str("installdir"); dir != "" {
				g.installDir = filepath.Join(lib, "steamapps", "common", dir)
			}
		}
	}

	// Temps de jeu du compte choisi
	if steamID == "" && len(ls.Users) > 0 {
		steamID = ls.Users[0].SteamID
	}
	if id64, err := strconv.ParseUint(steamID, 10, 64); err == nil && id64 > steamID64Base {
		account := strconv.FormatUint(id64-steamID64Base, 10)
		cfg := readVDF(filepath.Join(root, "userdata", account, "config", "localconfig.vdf"))
		if apps := cfg.Block("UserLocalConfigStore", "Software", "Valve", "Steam", "apps"); apps != nil {
			for k, v := range apps {
				a, _ := v.(KV)
				id, err := strconv.Atoi(k)
				if err != nil || a == nil {
					continue
				}
				pt, _ := strconv.Atoi(a.Str("Playtime"))
				pt2, _ := strconv.Atoi(a.Str("Playtime2wks"))
				last, _ := strconv.ParseInt(a.Str("LastPlayed"), 10, 64)
				if pt == 0 && last == 0 {
					continue // simple entrée de config, pas un jeu lancé
				}
				g := ls.game(id)
				g.PlaytimeMinutes, g.Playtime2Weeks = pt, pt2
				if last > 0 {
					t := time.Unix(last, 0).UTC()
					g.LastPlayed = &t
				}
			}
		}
	}
	return ls
}

func (ls *LocalSteam) game(id int) *Game {
	g := ls.games[id]
	if g == nil {
		g = &Game{AppID: id, HeaderURL: HeaderURL(id)}
		ls.games[id] = g
	}
	return g
}

// HeaderURL : bannière officielle du jeu sur le CDN de Steam.
func HeaderURL(appID int) string {
	return "https://cdn.cloudflare.steamstatic.com/steam/apps/" + strconv.Itoa(appID) + "/header.jpg"
}

// isTool écarte les « jeux » qui n'en sont pas (Steamworks, Proton, redistribuables).
func isTool(id int, name string) bool {
	if id == 228980 || id == 1070560 || id == 1391110 || id == 1628350 { // Steamworks Common, Steam Linux Runtime…
		return true
	}
	n := strings.ToLower(name)
	return strings.HasPrefix(n, "proton ") || strings.HasPrefix(n, "steam linux runtime") || strings.Contains(n, "redistributable")
}
