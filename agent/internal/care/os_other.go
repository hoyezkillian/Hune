//go:build !windows

package care

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"time"
)

func fileDate(info fs.FileInfo) time.Time { return info.ModTime() }
func cloudOnly(fs.FileInfo) bool          { return false }

func userDirs() dirs {
	d := dirs{temp: []string{os.TempDir()}}
	home, err := os.UserHomeDir()
	if err != nil {
		return d
	}
	for i, names := range [][]string{{"Téléchargements", "Downloads"}, {"Bureau", "Desktop"}, {"Documents"}, {"Images", "Pictures"}, {"Vidéos", "Videos", "Movies"}, {"Musique", "Music"}} {
		for _, n := range names {
			p := filepath.Join(home, n)
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				if i == 0 {
					d.downloads = p
				}
				d.personal = append(d.personal, p)
				break
			}
		}
	}
	return d
}

// trash déplace vers la corbeille du bureau (norme freedesktop sous Linux, ~/.Trash sur Mac).
// Si le déplacement échoue (autre disque), on laisse le fichier : jamais de suppression directe.
func trash(path string) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	dir, info := filepath.Join(home, ".Trash"), ""
	if runtime.GOOS != "darwin" {
		data := os.Getenv("XDG_DATA_HOME")
		if data == "" {
			data = filepath.Join(home, ".local", "share")
		}
		dir, info = filepath.Join(data, "Trash", "files"), filepath.Join(data, "Trash", "info")
		if err := os.MkdirAll(info, 0o700); err != nil {
			return err
		}
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	name := filepath.Base(path)
	for i := 2; ; i++ {
		if _, err := os.Lstat(filepath.Join(dir, name)); errors.Is(err, os.ErrNotExist) {
			break
		}
		name = fmt.Sprintf("%d-%s", i, filepath.Base(path))
	}
	note := filepath.Join(info, name+".trashinfo")
	if info != "" {
		body := fmt.Sprintf("[Trash Info]\nPath=%s\nDeletionDate=%s\n", (&url.URL{Path: path}).EscapedPath(), time.Now().Format("2006-01-02T15:04:05"))
		if err := os.WriteFile(note, []byte(body), 0o600); err != nil {
			return err
		}
	}
	if err := os.Rename(path, filepath.Join(dir, name)); err != nil {
		if info != "" {
			_ = os.Remove(note)
		}
		return err
	}
	return nil
}

func binInfo() Bin              { return Bin{} }
func openBin() error            { return errors.New("non géré") }
func emptyBin() error           { return errors.New("à vider depuis le bureau") }
func restartPC() error          { return errors.New("non géré") }
func shutdownPC() error         { return errors.New("non géré") }
func openSettings(string) error { return errors.New("non géré") }

func askClose(_ context.Context, pids []int32) {
	for _, p := range pids {
		_ = syscall.Kill(int(p), syscall.SIGTERM)
	}
}
