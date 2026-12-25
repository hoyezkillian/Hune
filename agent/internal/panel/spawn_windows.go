package panel

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"os"
	"os/exec"
	"sync"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

const Supported = true

var (
	user32                 = windows.NewLazySystemDLL("user32.dll")
	procAllowSetForeground = user32.NewProc("AllowSetForegroundWindow")
)

func init() {
	// La bibliothèque WebView2 vide ces variables dès le chargement du programme. Les applis
	// lancées par Hune en hériteraient : on les retire. La fenêtre les remettra pour elle seule.
	for _, k := range []string{"PIPE_FOR_SCRIPT_DEBUGGER", "ADDITIONAL_BROWSER_ARGUMENTS", "RELEASE_CHANNEL_PREFERENCE", "BROWSER_EXECUTABLE_FOLDER", "USER_DATA_FOLDER"} {
		_ = os.Unsetenv("WEBVIEW2_" + k)
	}
}

// window : la fenêtre, vue depuis Hune.
type window struct {
	cmd *exec.Cmd
	in  io.WriteCloser
	mu  sync.Mutex
}

// setup : ce que la fenêtre lit en premier sur son entrée.
type setup struct {
	URL      string   `json:"url"`
	DataDir  string   `json:"dataDir"`
	Settings Settings `json:"settings"`
}

// windowArgs : comment ce programme lance sa copie. Les tests le remplacent.
var windowArgs = []string{"-panel"}

func spawn(url, dataDir string, s Settings, events func(event), done func()) (process, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(exe, windowArgs...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: false, CreationFlags: windows.CREATE_NO_WINDOW}
	cmd.Stderr = os.Stderr
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, errors.New("impossible d’ouvrir le panneau")
	}
	w := &window{cmd: cmd, in: in}
	go func() {
		readLines(out, events)
		if err := cmd.Wait(); err != nil {
			log.Printf("panneau : %v", err)
		}
		done()
	}()
	return w, w.write(setup{URL: url, DataDir: dataDir, Settings: s})
}

func (w *window) Send(o order) error {
	// Seul le programme qui a reçu la touche peut passer devant les autres : Hune donne ce
	// droit à sa fenêtre.
	procAllowSetForeground.Call(uintptr(w.cmd.Process.Pid))
	return w.write(o)
}

func (w *window) write(v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if _, err := w.in.Write(append(b, '\n')); err != nil {
		return errors.New("le panneau s’est fermé : réessaie")
	}
	return nil
}

// Stop ferme son entrée, ce qui la fait quitter ; si elle ne répond pas, on l'arrête.
func (w *window) Stop() {
	_ = w.in.Close()
	p := w.cmd.Process
	time.AfterFunc(2*time.Second, func() { _ = p.Kill() })
}
