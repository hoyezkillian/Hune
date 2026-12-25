package care

import (
	"context"
	"errors"
	"fmt"
	"math"
	"os"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/shirou/gopsutil/v4/process"

	"github.com/hoyezkillian/hune/agent/internal/system"
	"github.com/hoyezkillian/hune/agent/internal/text"

	"github.com/hoyezkillian/hune/agent/internal/procs"
)

// Action : le bouton proposé à côté d'une cause.
type Action struct {
	Kind  string `json:"kind"`  // close | clean | restart
	App   string `json:"app"`   // nom exact du programme (kind = close)
	Label string `json:"label"` // texte du bouton
}

// Finding : une cause de lenteur, expliquée sans mot technique.
type Finding struct {
	ID      string   `json:"id"`
	Level   string   `json:"level"` // ok (simple conseil) | warning | critical
	Title   string   `json:"title"`
	Text    string   `json:"text"`
	Actions []Action `json:"actions"`
}

// Diagnosis : ce que renvoie GET /api/care/diagnosis.
type Diagnosis struct {
	At       time.Time `json:"at"`
	Level    string    `json:"level"`
	Headline string    `json:"headline"`
	Findings []Finding `json:"findings"`
	// Checked : ce qui a été vérifié et va bien
	Checked []string `json:"checked"`
}

// Seuils : on ne parle que de ce qui se sent vraiment à l'usage.
const (
	cpuBusy, cpuFull = 70.0, 90.0
	ramBusy, ramFull = 85.0, 93.0
	diskFullPct      = 90.0
	diskLowGB        = 15.0
	longUptime       = 7 * 24 * 3600
	cpuWindow        = 30.0 // secondes : un pic d'une seconde n'est pas une lenteur
)

type facts struct {
	metrics   system.Metrics
	hardware  system.Hardware
	uptime    uint64
	apps      []App
	game      string
	gameExes  []string
	protected func(string) bool
	windows   bool
}

func (m *Module) diagnose(ctx context.Context) Diagnosis {
	f := facts{metrics: m.deps.Metrics(), hardware: m.deps.Hardware(), uptime: m.deps.Uptime(), apps: m.deps.Apps(), protected: m.deps.Protected, windows: runtime.GOOS == "windows"}
	f.game, f.gameExes = m.deps.Game(ctx)
	d := analyze(f)
	d.At = time.Now().UTC()
	return d
}

func analyze(f facts) Diagnosis {
	d := Diagnosis{Level: "ok", Findings: []Finding{}, Checked: []string{}}
	add := func(x Finding) {
		if x.Actions == nil {
			x.Actions = []Action{}
		}
		d.Findings = append(d.Findings, x)
	}
	mt := f.metrics

	// Processeur : moyenne des 30 dernières secondes.
	cpu := recent(mt.CPUHistory, mt.IntervalSeconds, mt.CPUPercent)
	if cpu >= cpuBusy {
		x := Finding{ID: "cpu", Level: "warning", Title: "Ton PC travaille beaucoup en ce moment"}
		if cpu >= cpuFull {
			x.Level, x.Title = "critical", "Ton PC tourne à fond"
		}
		x.Text, x.Actions = blame(f, func(a App) float64 { return a.CPUPercent }, 10,
			func(a App) string {
				return fmt.Sprintf("%s utilise à lui seul %.0f %% de sa puissance.", friendly(a.Name), a.CPUPercent)
			},
			"Plusieurs programmes se partagent sa puissance. Attends une minute : si ça continue, ferme ce dont tu n’as pas besoin.")
		add(x)
	} else {
		d.Checked = append(d.Checked, "Processeur")
	}

	// Mémoire
	if mt.RAMTotalGB > 0 {
		if pct := mt.RAMUsedGB / mt.RAMTotalGB * 100; pct >= ramBusy {
			x := Finding{ID: "ram", Level: "warning", Title: "Trop de choses sont ouvertes en même temps"}
			if pct >= ramFull {
				x.Level = "critical"
			}
			text, actions := blame(f, func(a App) float64 { return a.RAMMB }, 500,
				func(a App) string {
					return fmt.Sprintf("Le plus gros est %s (%s).", friendly(a.Name), gb(a.RAMMB/1024))
				},
				"Ferme les fenêtres et les onglets dont tu n’as pas besoin.")
			x.Text = fmt.Sprintf("La mémoire est remplie à %.0f %%, alors ton PC doit sans cesse ranger et ressortir des choses. %s", pct, text)
			x.Actions = actions
			add(x)
		} else {
			d.Checked = append(d.Checked, "Mémoire")
		}
	}

	// Disque du système
	if disk, ok := systemDisk(mt.Disks, f.windows); ok {
		free := disk.TotalGB - disk.UsedGB
		pct := disk.UsedGB / disk.TotalGB * 100
		if pct >= diskFullPct || free < min(diskLowGB, disk.TotalGB/5) {
			x := Finding{ID: "disk", Level: "warning", Title: "Ton disque est presque plein",
				Text:    fmt.Sprintf("Il reste %s sur %s. Ton PC a besoin de place libre pour bien fonctionner.", gb(free), disk.Mount),
				Actions: []Action{{Kind: "clean", Label: "Faire de la place"}}}
			if free < 5 {
				x.Level = "critical"
			}
			add(x)
		} else {
			d.Checked = append(d.Checked, "Place sur le disque")
		}
	}

	// Longtemps sans redémarrage (sur un PC : un serveur Linux est fait pour rester allumé)
	if f.windows {
		if f.uptime >= longUptime {
			add(Finding{ID: "uptime", Level: "warning", Title: fmt.Sprintf("Ton PC n’a pas redémarré depuis %d jours", f.uptime/86400),
				Text:    "Un redémarrage remet tout à neuf. L’éteindre ne suffit pas toujours : il faut choisir « Redémarrer ». Enregistre ton travail avant.",
				Actions: []Action{{Kind: "restart", Label: "Redémarrer mon PC"}}})
		} else {
			d.Checked = append(d.Checked, "Dernier redémarrage")
		}
	}

	for _, x := range d.Findings {
		if x.Level == "critical" || d.Level == "ok" {
			d.Level = x.Level
		}
	}
	switch n := len(d.Findings); {
	case n == 1:
		d.Headline = d.Findings[0].Title + "."
	case n > 1:
		d.Headline = fmt.Sprintf("J’ai trouvé %d raisons.", n)
	default:
		d.Headline = "Rien ne ralentit ton PC en ce moment."
	}

	// Conseil de fond, sans alarmer : que des disques durs classiques (les disques virtuels de Linux se déclarent souvent ainsi à tort).
	if f.windows && onlyHDD(f.hardware.Storage) {
		add(Finding{ID: "hdd", Level: "ok", Title: "Ton disque est d’un modèle lent",
			Text: "Ton PC utilise un disque dur classique. Le remplacer par un SSD est ce qui change le plus la vitesse d’un PC, surtout au démarrage."})
	}
	// Le plus grave d'abord.
	slices.SortStableFunc(d.Findings, func(a, b Finding) int { return rank(b.Level) - rank(a.Level) })
	return d
}

func rank(level string) int { return map[string]int{"ok": 0, "warning": 1, "critical": 2}[level] }

// blame cherche le programme responsable et le bouton qui va avec.
func blame(f facts, weight func(App) float64, minimum float64, describe func(App) string, nobody string) (string, []Action) {
	apps := slices.Clone(f.apps)
	slices.SortStableFunc(apps, func(a, b App) int {
		return int(math.Copysign(1, weight(b)-weight(a)))
	})
	var top *App
	for i := range apps {
		b := base(apps[i].Name)
		if weight(apps[i]) < minimum {
			break
		}
		if b == "" || strings.Contains(b, "idle") || procs.IsHune(b) || b == "memory compression" {
			continue
		}
		top = &apps[i]
		break
	}
	if top == nil {
		return nobody, nil
	}
	b, text := base(top.Name), describe(*top)
	switch {
	case slices.ContainsFunc(f.gameExes, func(e string) bool { return base(e) == b }):
		return text + " C’est ton jeu en cours : c’est normal. Si " + f.game + " saccade, baisse un peu sa qualité graphique.", nil
	case systemNotes[b] != "":
		return text + " " + systemNotes[b], nil
	case browsers[b]:
		// Pas de bouton : fermer le navigateur fermerait aussi la fenêtre de Hune.
		return text + " Ferme les onglets que tu n’utilises plus.", nil
	case f.protected(top.Name):
		return text + " Ton PC en a besoin pour fonctionner : attends quelques minutes, ou redémarre si ça dure.", nil
	}
	return text, []Action{{Kind: "close", App: top.Name, Label: "Fermer " + friendly(top.Name)}}
}

var browsers = map[string]bool{"chrome": true, "msedge": true, "firefox": true, "brave": true, "opera": true, "vivaldi": true, "msedgewebview2": true}

// Programmes de Windows qui travaillent par moments : dire quoi, et quand ça s'arrête.
var systemNotes = map[string]string{
	"msmpeng":          "C’est l’antivirus de Windows qui vérifie tes fichiers : il s’arrêtera tout seul.",
	"tiworker":         "Windows installe des mises à jour : laisse-le finir, puis redémarre.",
	"trustedinstaller": "Windows installe des mises à jour : laisse-le finir, puis redémarre.",
	"searchindexer":    "Windows range tes fichiers pour les retrouver plus vite : il s’arrêtera tout seul.",
	"onedrive":         "OneDrive synchronise tes fichiers : ça ira mieux quand il aura fini.",
	"compattelrunner":  "C’est une vérification de Windows : elle s’arrêtera toute seule.",
	"system":           "C’est Windows lui-même. Si ça dure, redémarre ton PC.",
	"svchost":          "C’est Windows lui-même. Si ça dure, redémarre ton PC.",
	"dwm":              "C’est l’affichage de Windows. Si ça dure, redémarre ton PC.",
	"wmiprvse":         "C’est Windows lui-même. Si ça dure, redémarre ton PC.",
	"steam":            "Steam installe ou met sûrement un jeu à jour : ça ira mieux quand il aura fini.",
	"obs64":            "C’est normal pendant un live ou un enregistrement.",
}

var names = map[string]string{
	"chrome": "Google Chrome", "msedge": "Microsoft Edge", "msedgewebview2": "Microsoft Edge", "firefox": "Firefox", "brave": "Brave", "opera": "Opera",
	"msmpeng": "L’antivirus de Windows", "tiworker": "Windows Update", "trustedinstaller": "Windows Update", "searchindexer": "La recherche de Windows",
	"compattelrunner": "Windows", "system": "Windows", "svchost": "Windows", "dwm": "Windows", "wmiprvse": "Windows", "obs64": "OBS",
	"code": "Visual Studio Code", "ms-teams": "Teams", "winword": "Word", "excel": "Excel", "explorer": "L’Explorateur de fichiers",
	"photoshop": "Photoshop", "adobe premiere pro": "Premiere Pro", "epicgameslauncher": "Epic Games",
}

func base(name string) string {
	return strings.TrimSuffix(strings.ToLower(strings.TrimSpace(name)), ".exe")
}

func friendly(name string) string {
	b := base(name)
	if n := names[b]; n != "" {
		return n
	}
	n := strings.TrimSpace(name)
	if strings.HasSuffix(strings.ToLower(n), ".exe") {
		n = n[:len(n)-4]
	}
	if n == "" {
		return name
	}
	r := []rune(n)
	return strings.ToUpper(string(r[0])) + string(r[1:])
}

func recent(history []float64, interval, fallback float64) float64 {
	if len(history) == 0 || interval <= 0 {
		return fallback
	}
	n := max(1, min(len(history), int(cpuWindow/interval)))
	sum := 0.0
	for _, v := range history[len(history)-n:] {
		sum += v
	}
	return sum / float64(n)
}

func systemDisk(disks []system.Disk, windows bool) (system.Disk, bool) {
	want := "/"
	if windows {
		want = "C:"
		if d := os.Getenv("SystemDrive"); d != "" {
			want = d
		}
	}
	for _, d := range disks {
		if d.TotalGB > 0 && strings.EqualFold(strings.TrimRight(d.Mount, `\`), want) {
			return d, true
		}
	}
	return system.Disk{}, false
}

func onlyHDD(drives []system.DriveInfo) bool {
	for _, d := range drives {
		if d.Bus != "USB" && d.Media != "HDD" {
			return false // SSD ou inconnu : dans le doute, on ne dit rien
		}
	}
	return slices.ContainsFunc(drives, func(d system.DriveInfo) bool { return d.Bus != "USB" })
}

func gb(v float64) string {
	if v < 1 {
		return fmt.Sprintf("%.0f Mo", v*1024)
	}
	return text.Dec(v) + " Go"
}

// closeApp demande au programme de se fermer, comme un clic sur sa croix : il peut encore
// proposer d'enregistrer. force = true l'arrête net (second clic, après avertissement).
// Renvoie false si le programme tourne encore.
func (m *Module) closeApp(ctx context.Context, name string, force bool) (bool, error) {
	b := base(name)
	if b == "" || m.deps.Protected(name) || browsers[b] || systemNotes[b] != "" {
		return false, errors.New("Ce programme ne peut pas être fermé d’ici.")
	}
	if force {
		if _, err := m.deps.ForceStop(ctx, []string{name}); err != nil {
			return false, err
		}
		return true, nil
	}
	pids := running(ctx, b)
	if len(pids) == 0 {
		return true, nil // déjà fermé
	}
	askClose(ctx, pids)
	for range 10 {
		select {
		case <-ctx.Done():
			return false, ctx.Err()
		case <-time.After(500 * time.Millisecond):
		}
		if len(running(ctx, b)) == 0 {
			return true, nil
		}
	}
	return false, nil
}

func running(ctx context.Context, b string) []int32 {
	procs, err := process.ProcessesWithContext(ctx)
	if err != nil {
		return nil
	}
	var out []int32
	for _, p := range procs {
		if n, err := p.NameWithContext(ctx); err == nil && base(n) == b && int(p.Pid) != os.Getpid() {
			out = append(out, p.Pid)
		}
	}
	return out
}
