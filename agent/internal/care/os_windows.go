//go:build windows

package care

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// fileDate : date la plus récente entre modification et création. Un fichier extrait d'une
// archive garde sa vieille date de modification : seule sa création dit qu'il vient d'arriver.
func fileDate(info fs.FileInfo) time.Time {
	t := info.ModTime()
	if d, ok := info.Sys().(*syscall.Win32FileAttributeData); ok {
		if c := time.Unix(0, d.CreationTime.Nanoseconds()); c.After(t) {
			return c
		}
	}
	return t
}

// cloudOnly : fichier OneDrive « en ligne uniquement ». Il ne prend pas de place, et le lire le téléchargerait.
func cloudOnly(info fs.FileInfo) bool {
	const offline, recallOnOpen, recallOnAccess = 0x1000, 0x40000, 0x400000
	d, ok := info.Sys().(*syscall.Win32FileAttributeData)
	return ok && d.FileAttributes&(offline|recallOnOpen|recallOnAccess) != 0
}

func userDirs() dirs {
	known := func(id *windows.KNOWNFOLDERID) string {
		p, err := windows.KnownFolderPath(id, 0)
		if err != nil {
			return ""
		}
		return p
	}
	d := dirs{temp: []string{os.TempDir()}, downloads: known(windows.FOLDERID_Downloads)}
	if w, err := windows.GetWindowsDirectory(); err == nil {
		if t := filepath.Join(w, "Temp"); t != filepath.Clean(os.TempDir()) {
			d.temp = append(d.temp, t)
		}
	}
	if l := known(windows.FOLDERID_LocalAppData); l != "" {
		d.temp = append(d.temp, filepath.Join(l, "CrashDumps"))
	}
	for _, id := range []*windows.KNOWNFOLDERID{windows.FOLDERID_Downloads, windows.FOLDERID_Desktop, windows.FOLDERID_Documents, windows.FOLDERID_Pictures, windows.FOLDERID_Videos, windows.FOLDERID_Music} {
		if p := known(id); p != "" {
			d.personal = append(d.personal, p)
		}
	}
	return d
}

var (
	shell32           = windows.NewLazySystemDLL("shell32.dll")
	shFileOperation   = shell32.NewProc("SHFileOperationW")
	shQueryRecycleBin = shell32.NewProc("SHQueryRecycleBinW")
	shEmptyRecycleBin = shell32.NewProc("SHEmptyRecycleBinW")
)

// shFileOpStruct : SHFILEOPSTRUCTW (alignement 64 bits).
type shFileOpStruct struct {
	hwnd     uintptr
	fn       uint32
	from, to *uint16
	flags    uint16
	aborted  int32
	mappings uintptr
	title    *uint16
}

// trash met un fichier ou un dossier dans la corbeille de Windows.
func trash(path string) error {
	const (
		foDelete          = 3
		fofSilent         = 0x4
		fofNoConfirmation = 0x10
		fofAllowUndo      = 0x40 // corbeille plutôt que suppression
		fofNoErrorUI      = 0x400
		fofWantNukeWarn   = 0x4000 // si la corbeille ne peut pas le garder, Windows demande avant de supprimer
	)
	from, err := windows.UTF16FromString(path)
	if err != nil {
		return err
	}
	from = append(from, 0) // la liste se termine par deux zéros
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err == nil {
		defer windows.CoUninitialize()
	}
	op := shFileOpStruct{fn: foDelete, from: &from[0], flags: fofSilent | fofNoConfirmation | fofAllowUndo | fofNoErrorUI | fofWantNukeWarn}
	r, _, _ := shFileOperation.Call(uintptr(unsafe.Pointer(&op)))
	runtime.KeepAlive(from)
	if r != 0 {
		return fmt.Errorf("corbeille : erreur %#x", r)
	}
	if op.aborted != 0 {
		return errors.New("annulé")
	}
	if _, err := os.Lstat(path); err == nil {
		return errors.New("toujours là")
	}
	return nil
}

func binInfo() Bin {
	var q struct {
		size  uint32
		bytes int64
		count int64
	}
	q.size = uint32(unsafe.Sizeof(q))
	r, _, _ := shQueryRecycleBin.Call(0, uintptr(unsafe.Pointer(&q)))
	if r != 0 {
		return Bin{}
	}
	return Bin{Supported: true, Count: q.count, Bytes: q.bytes}
}

// openBin ouvre la vraie corbeille de Windows, où l'on peut restaurer un fichier.
// Start et pas Run : l'Explorateur renvoie un code d'erreur même quand tout va bien.
func openBin() error {
	dir, err := windows.GetWindowsDirectory()
	if err != nil {
		return err
	}
	cmd := exec.Command(filepath.Join(dir, "explorer.exe"), "shell:RecycleBinFolder")
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}

func emptyBin() error {
	if b := binInfo(); b.Supported && b.Count == 0 {
		return nil // déjà vide : Windows renverrait une erreur
	}
	const noConfirmation, noProgress, noSound = 1, 2, 4
	if r, _, _ := shEmptyRecycleBin.Call(0, 0, noConfirmation|noProgress|noSound); r != 0 {
		return fmt.Errorf("erreur %#x", r)
	}
	return nil
}

func hidden(ctx context.Context, exe string, args ...string) *exec.Cmd {
	if dir, err := windows.GetSystemDirectory(); err == nil {
		exe = filepath.Join(dir, exe)
	}
	cmd := exec.CommandContext(ctx, exe, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	return cmd
}

// askClose : taskkill SANS /F envoie la même demande que la croix de la fenêtre.
func askClose(ctx context.Context, pids []int32) {
	args := []string{}
	for _, p := range pids {
		args = append(args, "/PID", strconv.Itoa(int(p)))
	}
	_ = hidden(ctx, "taskkill.exe", args...).Run() // les copies sans fenêtre répondent « impossible » : normal
}

// restartPC : délai 0 exprès. Avec un délai, Windows forcerait la fermeture des programmes
// et le travail non enregistré serait perdu.
func restartPC() error {
	return hidden(context.Background(), "shutdown.exe", "/r", "/t", "0").Run()
}

// shutdownPC : délai 0 pour la même raison. Un travail non enregistré retient l'extinction.
func shutdownPC() error {
	return hidden(context.Background(), "shutdown.exe", "/s", "/t", "0").Run()
}

// openSettings ouvre une page des Paramètres de Windows (adresse prise dans settingsPages).
func openSettings(uri string) error {
	dir, err := windows.GetWindowsDirectory()
	if err != nil {
		return err
	}
	cmd := exec.Command(filepath.Join(dir, "explorer.exe"), uri)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
