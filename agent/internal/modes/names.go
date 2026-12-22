package modes

// Reconnaître les programmes, et proposer un contenu de départ pour chaque mode.

import (
	"sort"
	"strings"
	"unicode"
)

// Jamais proposés ni fermés : Windows, les pilotes, OBS (un live peut être en cours) et Hune.
var protected = map[string]bool{}

func init() {
	for _, n := range []string{
		"system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "svchost", "dwm", "explorer",
		"fontdrvhost", "sihost", "taskhostw", "ctfmon", "runtimebroker", "searchhost", "startmenuexperiencehost", "shellexperiencehost",
		"textinputhost", "audiodg", "spoolsv", "msmpeng", "nissrv", "mpdefendercoreservice", "securityhealthservice", "securityhealthsystray",
		"smartscreen", "conhost", "openconsole", "dllhost", "wmiprvse", "systemsettings", "applicationframehost", "lockapp", "widgets",
		"widgetservice", "msedgewebview2", "crossdeviceservice", "phoneexperiencehost", "nvcontainer", "nvdisplay.container", "nvidia overlay",
		"nvidia web helper", "steamwebhelper", "steamservice", "gameoverlayui", "obs64", "obs32", "obs", "obs-browser-page",
		"hune", "hune-windows-amd64", "dash-safety", "tailscaled", "tailscale-ipn",
	} {
		protected[n] = true
	}
}

func isProtected(name string) bool { return protected[baseName(name)] }

func baseName(n string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(n)), ".exe")
}

// plain ne garde que lettres et chiffres : « Battle.net » et « battle net » deviennent pareils.
func plain(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, s)
}

// sameApp : cette appli du menu Démarrer est-elle ce programme ? Windows ne donne pas le lien.
// On compare le nom affiché, puis le .exe quand l'identifiant en contient un
// ({GUID}\Steam\steam.exe, Microsoft.Office.WINWORD.EXE.15).
func sameApp(it Item, p Program) bool {
	name := plain(it.Name)
	if name != "" && (name == plain(p.Name) || name == plain(p.Label)) {
		return true
	}
	id := strings.ToLower(it.ID)
	i := strings.LastIndex(id, ".exe")
	if i < 0 {
		return false
	}
	exe := id[:i]
	exe = exe[strings.LastIndexAny(exe, `\/`)+1:]
	return exe == baseName(p.Name) || strings.HasSuffix(exe, "."+baseName(p.Name))
}

// Entrées du menu Démarrer qui ne sont pas des applis.
var noise = []string{"uninstall", "désinstall", "readme", "lisez-moi", "release notes", "documentation", "website", "site web"}

func cleanApps(in []App) []App {
	out := []App{}
	seen := map[string]bool{}
next:
	for _, a := range in {
		a.Name = strings.TrimSpace(a.Name)
		low := strings.ToLower(a.Name)
		id := strings.ToLower(a.ID)
		if a.Name == "" || a.ID == "" || seen[low] || low == "hune" || strings.HasPrefix(id, "http:") || strings.HasPrefix(id, "https:") {
			continue
		}
		for _, ext := range []string{".chm", ".txt", ".pdf", ".html", ".htm", ".url"} { // fichiers d'aide
			if strings.HasSuffix(id, ext) {
				continue next
			}
		}
		for _, n := range noise {
			if strings.Contains(low, n) {
				continue next
			}
		}
		seen[low] = true
		out = append(out, a)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

// Propositions de départ : noms d'applis à ouvrir, programmes à fermer. Seul ce qui est
// installé ou ouvert sur le PC est proposé, et rien n'est enregistré sans l'utilisateur.
var openIdeas = map[string][]string{
	"game":    {"Steam", "Discord"},
	"work":    {"Visual Studio Code", "Obsidian", "Outlook", "Microsoft Teams"},
	"evening": {"Spotify", "Netflix", "Disney+", "Prime Video"},
}

var closeIdeas = map[string][]Program{
	"game":    {{"ms-teams", "Microsoft Teams"}, {"outlook", "Outlook"}, {"olk", "Outlook"}, {"winword", "Microsoft Word"}, {"excel", "Microsoft Excel"}, {"powerpnt", "Microsoft PowerPoint"}},
	"work":    {{"steam", "Steam"}, {"epicgameslauncher", "Epic Games Launcher"}, {"battle.net", "Battle.net"}, {"riotclientservices", "Riot Client"}, {"eadesktop", "EA app"}},
	"evening": {{"ms-teams", "Microsoft Teams"}, {"outlook", "Outlook"}, {"olk", "Outlook"}, {"code", "Visual Studio Code"}, {"epicgameslauncher", "Epic Games Launcher"}},
}

func suggest(id string, apps []App, running []Running) Mode {
	md := Mode{ID: id, Open: []Item{}, Close: []Program{}}
	for _, want := range openIdeas[id] {
		for _, a := range apps {
			if plain(a.Name) == plain(want) {
				md.Open = append(md.Open, Item{Kind: "app", ID: a.ID, Name: a.Name})
				break
			}
		}
	}
	for _, p := range closeIdeas[id] {
		here := false
		for _, r := range running {
			if r.Name == p.Name {
				here, p.Label = true, r.Label
			}
		}
		for _, a := range apps {
			here = here || sameApp(Item{ID: a.ID, Name: a.Name}, p)
		}
		for _, c := range md.Close { // « Outlook » existe en deux versions : une seule ligne
			here = here && c.Label != p.Label
		}
		if here {
			md.Close = append(md.Close, p)
		}
	}
	return md
}
