package security

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"syscall"
	"time"

	"unsafe"

	"github.com/hoyezkillian/hune/agent/internal/winstore"
	"github.com/hoyezkillian/hune/agent/internal/winwmi"
	"golang.org/x/sys/windows"
)

// Sous Windows : antivirus et pare-feu via WMI (la base d'infos système, voir system/hardware_windows.go),
// et journal de sécurité via l'outil intégré wevtutil (il ne marche qu'en administrateur).

func isElevated() bool {
	return windows.GetCurrentProcessToken().IsElevated()
}

func wmiQuery[T any](class, namespace string) ([]T, error) {
	return winwmi.Query[T](class, namespace)
}

// processNames construit la table PID → nom de tous les processus d'un coup, avec un
// "instantané" Toolhelp de Windows. Contrairement à l'ouverture de chaque processus,
// ça marche aussi sans droits administrateur pour les services système (svchost, lsass…).
func processNames() map[int32]string {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return nil
	}
	defer windows.CloseHandle(snap)
	names := map[int32]string{}
	var e windows.ProcessEntry32
	e.Size = uint32(unsafe.Sizeof(e))
	for err = windows.Process32First(snap, &e); err == nil; err = windows.Process32Next(snap, &e) {
		names[int32(e.ProcessID)] = windows.UTF16ToString(e.ExeFile[:])
	}
	return names
}

type mpComputerStatus struct {
	AMServiceEnabled              bool
	AntivirusEnabled              bool
	RealTimeProtectionEnabled     bool
	AntivirusSignatureVersion     string
	AntivirusSignatureLastUpdated time.Time
	QuickScanAge                  uint32
}
type mpThreat struct {
	ThreatID int64
	IsActive bool
}
type mpThreatDetection struct{ ThreatID int64 }
type antiVirusProduct struct {
	DisplayName              string
	PathToSignedReportingExe string
}

var envVar = regexp.MustCompile(`%([^%]+)%`)

// installed dit si le programme d'un antivirus existe encore sur le disque. Une désinstallation
// ratée laisse parfois l'inscription dans le Centre de sécurité alors que le logiciel a disparu.
func installed(path string) bool {
	if path == "" || strings.Contains(path, "://") { // Defender déclare "windowsdefender://"
		return true
	}
	path = envVar.ReplaceAllStringFunc(path, func(m string) string { return os.Getenv(strings.Trim(m, "%")) })
	_, err := os.Stat(path)
	return err == nil
}

type netFirewallProfile struct {
	Name    string
	Enabled uint16 // 1 = activé, 0 = désactivé
}

func readProtection(_ context.Context) Protection {
	p := Protection{Available: true, Antivirus: []string{}, AntivirusLeftovers: []string{}, Firewall: []Firewall{}, QuickScanAgeDays: -1, ThreatsDetected: -1, ThreatsActive: -1}

	// Antivirus déclarés au Centre de sécurité Windows (Defender ou un autre produit)
	if avs, err := wmiQuery[antiVirusProduct]("AntiVirusProduct", `root\SecurityCenter2`); err == nil {
		for _, a := range avs {
			if installed(a.PathToSignedReportingExe) {
				p.Antivirus = append(p.Antivirus, a.DisplayName)
			} else {
				p.AntivirusLeftovers = append(p.AntivirusLeftovers, a.DisplayName)
			}
		}
	}

	if st, err := wmiQuery[mpComputerStatus]("MSFT_MpComputerStatus", `root\Microsoft\Windows\Defender`); err == nil && len(st) > 0 {
		s := st[0]
		p.DefenderEnabled = s.AMServiceEnabled && s.AntivirusEnabled
		p.RealTime = s.RealTimeProtectionEnabled
		p.SignatureVersion = s.AntivirusSignatureVersion
		if !s.AntivirusSignatureLastUpdated.IsZero() {
			t := s.AntivirusSignatureLastUpdated.UTC()
			p.SignatureUpdated = &t
		}
		if s.QuickScanAge < 10000 { // 4294967295 = jamais
			p.QuickScanAgeDays = int(s.QuickScanAge)
		}
	} else if err != nil {
		log.Printf("defender: %v", err)
	}
	// Historique des détections (souvent déjà traitées) et menaces encore actives
	if th, err := wmiQuery[mpThreatDetection]("MSFT_MpThreatDetection", `root\Microsoft\Windows\Defender`); err == nil {
		p.ThreatsDetected = len(th)
	}
	if th, err := wmiQuery[mpThreat]("MSFT_MpThreat", `root\Microsoft\Windows\Defender`); err == nil {
		p.ThreatsActive = 0
		for _, t := range th {
			if t.IsActive {
				p.ThreatsActive++
			}
		}
	}

	if fw, err := wmiQuery[netFirewallProfile]("MSFT_NetFirewallProfile", `root\StandardCimv2`); err == nil && len(fw) > 0 {
		p.FirewallAvailable = true
		for _, f := range fw {
			p.Firewall = append(p.Firewall, Firewall{Profile: f.Name, Enabled: f.Enabled == 1})
		}
	} else if err != nil {
		log.Printf("pare-feu: %v", err)
	}
	return p
}

type win32Service struct{ Name, DisplayName, State, StartMode string }

// importantServices : services liés à la sécurité, affichés en priorité.
// La valeur dit l'état attendu : true = doit tourner, false = devrait être arrêté.
var importantServices = map[string]bool{
	"WinDefend":             true,  // antivirus Microsoft Defender
	"mpssvc":                true,  // pare-feu Windows
	"wscsvc":                true,  // centre de sécurité
	"SecurityHealthService": true,  // application Sécurité Windows
	"EventLog":              true,  // journal d'événements
	"BFE":                   true,  // moteur de filtrage (utilisé par le pare-feu)
	"wuauserv":              true,  // Windows Update (démarre à la demande : seul "désactivé" est un problème)
	"RemoteRegistry":        false, // registre à distance : mieux vaut arrêté
	"TermService":           false, // bureau à distance : ouvert = accessible depuis le réseau
	"sshd":                  false, // serveur SSH (s'il est installé)
}

func readServices(_ context.Context) ServiceList {
	list := ServiceList{Items: []Service{}}
	all, err := wmiQuery[win32Service]("Win32_Service", "")
	if err != nil {
		log.Printf("services: %v", err)
		return list
	}
	list.Available = true
	for _, s := range all {
		state := strings.ToLower(s.State)
		list.Total++
		if state == "running" {
			list.Running++
		} else {
			list.Stopped++
		}
		if run, ok := importantServices[s.Name]; ok {
			expected := "stopped"
			if run {
				expected = "running"
			}
			if s.Name == "wuauserv" {
				// Windows Update ne tourne que quand il en a besoin : arrêté est normal, désactivé ne l'est pas
				expected = ""
				if strings.EqualFold(s.StartMode, "Disabled") {
					state = "disabled"
				}
			}
			list.Items = append(list.Items, Service{Name: s.Name, DisplayName: s.DisplayName, State: state, StartMode: strings.ToLower(s.StartMode), Important: true, Expected: expected})
		}
	}
	return list
}

// --- Journal de sécurité ---

// wevtutil exécute une requête XPath sur le journal Security et renvoie les événements.
func wevtutil(ctx context.Context, query string) ([]winEvent, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "wevtutil", "qe", "Security", "/q:"+query, "/rd:true", "/c:400", "/f:xml")
	// Le .exe n'a pas de console (-H windowsgui) : sans ces options, Windows ouvrirait
	// une fenêtre CMD à chaque lecture du journal (toutes les quelques secondes en admin).
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	out, err := cmd.Output()
	if err != nil {
		return nil, err
	}
	return ParseWinEvents(out)
}

func readEvents(ctx context.Context, elevated bool) EventLog {
	log := EventLog{Items: []Event{}, Hours: eventHours}
	if !elevated && winstore.Active() {
		log.Reason = "La version du Microsoft Store n’a pas accès à ces informations : Windows les réserve à l’administrateur."
		return log
	}
	if !elevated {
		log.Reason = "Windows réserve ces informations à l’administrateur : clique sur « Relancer en admin » dans HUNE Security."
		return log
	}
	window := fmt.Sprintf("TimeCreated[timediff(@SystemTime) <= %d]", eventHours*3600*1000)
	// 1) ouvertures de session "humaines" : locale, déverrouillage, bureau à distance, cache
	logons := fmt.Sprintf("*[System[EventID=4624 and %s] and EventData[Data[@Name='LogonType']='2' or Data[@Name='LogonType']='7' or Data[@Name='LogonType']='10' or Data[@Name='LogonType']='11']]", window)
	// 2) échecs, verrouillages, comptes créés ou ajoutés à un groupe, journal effacé
	alerts := fmt.Sprintf("*[System[(EventID=4625 or EventID=4740 or EventID=4720 or EventID=4732 or EventID=1102) and %s]]", window)

	var raw []winEvent
	for _, q := range []string{logons, alerts} {
		evs, err := wevtutil(ctx, q)
		if err != nil {
			log.Reason = "Lecture du journal impossible : " + err.Error()
			return log
		}
		raw = append(raw, evs...)
	}
	log.Available = true
	for _, e := range raw {
		if ev, ok := InterpretWinEvent(e); ok {
			log.Items = append(log.Items, ev)
		}
	}
	MarkBruteForce(log.Items)
	log.Items = sortEvents(log.Items, 200)
	return log
}
