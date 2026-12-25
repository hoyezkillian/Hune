//go:build windows

package modes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"github.com/go-ole/go-ole"
	"github.com/go-ole/go-ole/oleutil"
	"github.com/shirou/gopsutil/v4/process"
	"golang.org/x/sys/windows"

	"github.com/hoyezkillian/hune/agent/internal/appdir"
)

var (
	user32           = windows.NewLazySystemDLL("user32.dll")
	procPostMessage  = user32.NewProc("PostMessageW")
	procGetWindowLen = user32.NewProc("GetWindowTextLengthW")
	procGetWindowLng = user32.NewProc("GetWindowLongW")

	enumCallback = windows.NewCallback(enumWindow) // créé une seule fois (nombre limité)
	enumMu       sync.Mutex
	enumResult   map[uint32][]windows.HWND // fenêtres de chaque processus, protégé par enumMu
)

const (
	wmClose        = 0x0010
	wsExToolWindow = 0x00000080
)

type win struct {
	openURL func(string) error
	mu      sync.Mutex
	labels  map[string]string
}

func newDesktop(openURL func(string) error) desktop {
	return &win{openURL: openURL, labels: map[string]string{}}
}

// Apps demande à Windows le contenu du menu Démarrer : logiciels classiques et applis du
// Microsoft Store, avec l'identifiant qui permet de les lancer. Lecture directe d'abord ;
// PowerShell, bien plus lent à démarrer, seulement si elle ne donne rien.
func (w *win) Apps(ctx context.Context) ([]App, error) {
	direct, cancel := context.WithTimeout(ctx, 30*time.Second)
	apps, err := shellApps(direct)
	cancel()
	if err == nil && len(apps) > 0 {
		return apps, nil
	}
	log.Printf("modes : lecture directe du menu Démarrer : %d applis, %v", len(apps), err)
	return powershellApps(ctx)
}

// shellApps lit le dossier « Applications » de l'Explorateur (shell:AppsFolder), comme le fait
// Get-StartApps. Si Windows ne répond pas, on n'attend pas plus que ctx.
func shellApps(ctx context.Context) ([]App, error) {
	type answer struct {
		apps []App
		err  error
	}
	done := make(chan answer, 1)
	go func() {
		// Thread réservé à cette lecture, jamais rendu : Go le détruit à la fin, et le réglage
		// de COM (l'interface d'objets de Windows) ne gêne personne d'autre.
		runtime.LockOSThread()
		apps, err := readAppsFolder()
		done <- answer{apps, err}
	}()
	select {
	case a := <-done:
		return a.apps, a.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func readAppsFolder() ([]App, error) {
	if err := ole.CoInitializeEx(0, ole.COINIT_APARTMENTTHREADED); err != nil {
		return nil, err
	}
	defer ole.CoUninitialize()
	unknown, err := oleutil.CreateObject("Shell.Application")
	if err != nil {
		return nil, err
	}
	defer unknown.Release()
	shell, err := unknown.QueryInterface(ole.IID_IDispatch)
	if err != nil {
		return nil, err
	}
	defer shell.Release()
	folder, err := oleutil.CallMethod(shell, "NameSpace", "shell:AppsFolder")
	if err != nil {
		return nil, err
	}
	defer folder.Clear()
	if folder.ToIDispatch() == nil {
		return nil, errors.New("dossier des applis introuvable")
	}
	items, err := oleutil.CallMethod(folder.ToIDispatch(), "Items")
	if err != nil {
		return nil, err
	}
	defer items.Clear()
	if items.ToIDispatch() == nil {
		return nil, errors.New("dossier des applis vide")
	}
	count, err := oleutil.GetProperty(items.ToIDispatch(), "Count")
	if err != nil {
		return nil, err
	}
	var apps []App
	for i := range int32(count.Val) {
		if a, err := appAt(items.ToIDispatch(), i); err == nil { // une entrée abîmée ne cache pas les autres
			apps = append(apps, a)
		}
	}
	return apps, nil
}

func appAt(items *ole.IDispatch, i int32) (App, error) {
	v, err := oleutil.CallMethod(items, "Item", i)
	if err != nil {
		return App{}, err
	}
	defer v.Clear()
	item := v.ToIDispatch()
	if item == nil {
		return App{}, errors.New("entrée vide")
	}
	name, err := text(item, "Name")
	if err != nil {
		return App{}, err
	}
	id, err := text(item, "Path")
	return App{ID: id, Name: name}, err
}

func text(item *ole.IDispatch, property string) (string, error) {
	v, err := oleutil.GetProperty(item, property)
	if err != nil {
		return "", err
	}
	defer v.Clear()
	return v.ToString(), nil
}

func powershellApps(ctx context.Context) ([]App, error) {
	cmd := exec.CommandContext(ctx, "powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
		"[Console]::OutputEncoding=[Text.Encoding]::UTF8; ConvertTo-Json -Compress @(Get-StartApps | Select-Object Name,AppID)")
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("Get-StartApps : %w", err)
	}
	return parseStartApps(out)
}

func enumWindow(h windows.HWND, _ uintptr) uintptr {
	if !windows.IsWindowVisible(h) {
		return 1
	}
	if n, _, _ := procGetWindowLen.Call(uintptr(h)); n == 0 {
		return 1 // fenêtres techniques, sans titre
	}
	exStyle := -20 // GWL_EXSTYLE
	if s, _, _ := procGetWindowLng.Call(uintptr(h), uintptr(exStyle)); s&wsExToolWindow != 0 {
		return 1
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(h, &pid); err == nil {
		enumResult[pid] = append(enumResult[pid], h)
	}
	return 1 // continuer l'énumération
}

func openWindows() map[uint32][]windows.HWND {
	enumMu.Lock()
	defer enumMu.Unlock()
	enumResult = map[uint32][]windows.HWND{}
	_ = windows.EnumWindows(enumCallback, nil)
	return enumResult
}

func (w *win) Procs(ctx context.Context) ([]Proc, error) {
	snap, err := windows.CreateToolhelp32Snapshot(windows.TH32CS_SNAPPROCESS, 0)
	if err != nil {
		return nil, err
	}
	defer windows.CloseHandle(snap)

	wins := openWindows()
	var mine uint32
	_ = windows.ProcessIdToSessionId(uint32(os.Getpid()), &mine)
	winDir := strings.ToLower(os.Getenv("SystemRoot")) + `\`
	profile := ""
	if d := appdir.Dir(); d != "" {
		profile = strings.ToLower(filepath.Join(d, "browser"))
	}
	hune := map[int32]bool{}

	var out []Proc
	e := windows.ProcessEntry32{Size: uint32(unsafe.Sizeof(windows.ProcessEntry32{}))}
	for err = windows.Process32First(snap, &e); err == nil; err = windows.Process32Next(snap, &e) {
		pid := e.ProcessID
		var session uint32
		// Seulement la session en cours : ni les services, ni un autre utilisateur connecté.
		if pid == 0 || pid == uint32(os.Getpid()) || windows.ProcessIdToSessionId(pid, &session) != nil || session != mine {
			continue
		}
		exe := exePath(pid)
		if exe == "" || strings.HasPrefix(strings.ToLower(exe), winDir) {
			continue
		}
		p := Proc{PID: int32(pid), Parent: int32(e.ParentProcessID), Name: windows.UTF16ToString(e.ExeFile[:]), Exe: exe, Windowed: len(wins[pid]) > 0}
		switch baseName(p.Name) {
		case "msedge", "chrome", "brave", "vivaldi":
			if pr, err := process.NewProcessWithContext(ctx, p.PID); err == nil && profile != "" {
				if line, err := pr.CmdlineWithContext(ctx); err == nil && strings.Contains(strings.ToLower(line), profile) {
					hune[p.PID] = true // la fenêtre « Application » de Hune
				}
			}
		}
		out = append(out, p)
	}
	if !errors.Is(err, windows.ERROR_NO_MORE_FILES) {
		return nil, err
	}
	return withoutTree(out, hune), nil
}

func exePath(pid uint32) string {
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(h)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(h, 0, &buf[0], &n) != nil {
		return ""
	}
	return windows.UTF16ToString(buf[:n])
}

// Label lit la « description » du .exe, celle du Gestionnaire des tâches (« Google Chrome »).
func (w *win) Label(exe string) string {
	if exe == "" {
		return ""
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	l, ok := w.labels[exe]
	if !ok {
		l = description(exe)
		w.labels[exe] = l
	}
	return l
}

func description(exe string) string {
	size, err := windows.GetFileVersionInfoSize(exe, nil)
	if err != nil || size == 0 {
		return ""
	}
	info := make([]byte, size)
	if windows.GetFileVersionInfo(exe, 0, size, unsafe.Pointer(&info[0])) != nil {
		return ""
	}
	// Le bloc de textes dépend de la langue du fichier : on lit d'abord laquelle.
	var tr *[2]uint16
	var n uint32
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), `\VarFileInfo\Translation`, unsafe.Pointer(&tr), &n) != nil || n < 4 {
		return ""
	}
	var text *uint16
	key := fmt.Sprintf(`\StringFileInfo\%04x%04x\FileDescription`, tr[0], tr[1])
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), key, unsafe.Pointer(&text), &n) != nil || n == 0 {
		return ""
	}
	return windows.UTF16ToString(unsafe.Slice(text, n))
}

// AskClose envoie WM_CLOSE à chaque fenêtre : le même message que la croix. Le programme peut
// donc demander « Enregistrer ? ». Windows le refuse si le programme est administrateur et pas Hune.
func (w *win) AskClose(p Proc) error {
	if baseName(p.Name) == "steam" { // ses fenêtres appartiennent à un autre processus
		return exec.Command(p.Exe, "-shutdown").Start()
	}
	for _, h := range openWindows()[uint32(p.PID)] {
		if ok, _, err := procPostMessage.Call(uintptr(h), wmClose, 0, 0); ok == 0 && errors.Is(err, windows.ERROR_ACCESS_DENIED) {
			return err
		}
	}
	return nil
}

func (w *win) Kill(p Proc) error {
	h, err := windows.OpenProcess(windows.PROCESS_TERMINATE, false, uint32(p.PID))
	if err != nil {
		return err
	}
	defer windows.CloseHandle(h)
	return windows.TerminateProcess(h, 1)
}

// Launch passe par l'Explorateur, comme un clic dans le menu Démarrer : même si Hune tourne en
// administrateur, l'appli s'ouvre avec les droits habituels.
func (w *win) Launch(id string) error { return explore(`shell:AppsFolder\` + id) }

func (w *win) LaunchFile(exe string) error {
	if _, err := os.Stat(exe); err != nil { // sinon l'Explorateur ouvrirait « Documents »
		return err
	}
	return explore(exe)
}

func explore(target string) error {
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "explorer.exe"), target)
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }() // l'Explorateur renvoie toujours 1 : son code ne dit rien
	return nil
}

func (w *win) OpenURL(u string) error { return w.openURL(u) }

func parseStartApps(out []byte) ([]App, error) {
	var raw []struct{ Name, AppID string }
	if err := json.Unmarshal([]byte(strings.TrimPrefix(strings.TrimSpace(string(out)), "\ufeff")), &raw); err != nil {
		return nil, fmt.Errorf("Get-StartApps : %w", err)
	}
	apps := make([]App, 0, len(raw))
	for _, a := range raw {
		apps = append(apps, App{ID: a.AppID, Name: a.Name})
	}
	return apps, nil
}
