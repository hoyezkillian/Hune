package actions

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/winwmi"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

// Le pare-feu Windows garde ses règles après un redémarrage.
const blocksForgotten = false

func isDenied(err error) bool { return errors.Is(err, os.ErrPermission) }

// system donne le chemin complet d'un outil de Windows : cette commande peut tourner en
// administrateur, on ne veut pas d'un faux netsh.exe trouvé ailleurs dans le PATH.
func system(name string) string {
	dir, err := windows.GetSystemDirectory()
	if err != nil {
		dir = `C:\Windows\System32`
	}
	return filepath.Join(dir, name)
}

func netsh(ctx context.Context, args ...string) error {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, system("netsh.exe"), append([]string{"advfirewall"}, args...)...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("netsh : %w (%s)", err, out)
	}
	return nil
}

func needAdmin() error {
	if !windows.GetCurrentProcessToken().IsElevated() {
		return ErrAdmin
	}
	return nil
}

func ruleName(ip netip.Addr) string { return "name=Hune-block-" + ip.String() }

// blockIP crée deux règles dans le pare-feu Windows : rien n'entre, rien ne sort.
func blockIP(ctx context.Context, ip netip.Addr) error {
	if err := needAdmin(); err != nil {
		return err
	}
	_ = netsh(ctx, "firewall", "delete", "rule", ruleName(ip)) // pas de doublon si on rebloque
	for _, dir := range []string{"dir=in", "dir=out"} {
		if err := netsh(ctx, "firewall", "add", "rule", ruleName(ip), dir, "action=block", "remoteip="+ip.String()); err != nil {
			return err
		}
	}
	return nil
}

func unblockIP(ctx context.Context, ip netip.Addr) error {
	if err := needAdmin(); err != nil {
		return err
	}
	// Échoue aussi quand la règle a déjà été retirée à la main : l'adresse est bien débloquée.
	if err := netsh(ctx, "firewall", "delete", "rule", ruleName(ip)); err != nil {
		if netsh(ctx, "firewall", "show", "rule", ruleName(ip)) == nil {
			return err
		}
	}
	return nil
}

func firewallOn(ctx context.Context, profile string) error {
	if err := needAdmin(); err != nil {
		return err
	}
	return netsh(ctx, "set", profile, "state", "on")
}

func service(name string, access uint32) (*mgr.Service, func(), error) {
	if err := needAdmin(); err != nil {
		return nil, nil, err
	}
	m, err := mgr.Connect()
	if err != nil {
		return nil, nil, serviceErr(err)
	}
	n, err := windows.UTF16PtrFromString(name)
	if err != nil {
		_ = m.Disconnect()
		return nil, nil, err
	}
	// On ne demande que les droits utiles : certains services refusent « tous les droits ».
	h, err := windows.OpenService(m.Handle, n, access)
	if err != nil {
		_ = m.Disconnect()
		return nil, nil, serviceErr(err)
	}
	s := &mgr.Service{Name: name, Handle: h}
	return s, func() { _ = s.Close(); _ = m.Disconnect() }, nil
}

func serviceErr(err error) error {
	if isDenied(err) {
		return ErrAdmin
	}
	return err
}

func startService(ctx context.Context, name string) error {
	s, done, err := service(name, windows.SERVICE_QUERY_CONFIG|windows.SERVICE_QUERY_STATUS|windows.SERVICE_START)
	if err != nil {
		return err
	}
	defer done()
	if c, err := s.Config(); err == nil && c.StartType == mgr.StartDisabled {
		if err := enable(name); err != nil {
			return err
		}
	}
	if err := s.Start(); err != nil && !errors.Is(err, windows.ERROR_SERVICE_ALREADY_RUNNING) {
		return serviceErr(err)
	}
	return wait(ctx, s, svc.Running)
}

// enable remet un service désactivé en démarrage « manuel » : Windows le lance quand il en a besoin.
func enable(name string) error {
	s, done, err := service(name, windows.SERVICE_CHANGE_CONFIG)
	if err != nil {
		return err
	}
	defer done()
	return serviceErr(windows.ChangeServiceConfig(s.Handle, windows.SERVICE_NO_CHANGE, mgr.StartManual, windows.SERVICE_NO_CHANGE, nil, nil, nil, nil, nil, nil, nil))
}

func stopService(ctx context.Context, name string) error {
	s, done, err := service(name, windows.SERVICE_QUERY_STATUS|windows.SERVICE_STOP|windows.SERVICE_ENUMERATE_DEPENDENTS)
	if err != nil {
		return err
	}
	defer done()
	// Windows refuse d'arrêter un service dont d'autres dépendent : on arrête ceux-là d'abord.
	if deps, err := s.ListDependentServices(svc.Active); err == nil {
		for _, d := range deps {
			if ds, dd, err := service(d, windows.SERVICE_QUERY_STATUS|windows.SERVICE_STOP); err == nil {
				if _, err := ds.Control(svc.Stop); err == nil {
					_ = wait(ctx, ds, svc.Stopped)
				}
				dd()
			}
		}
	}
	if _, err := s.Control(svc.Stop); err != nil && !errors.Is(err, windows.ERROR_SERVICE_NOT_ACTIVE) {
		return serviceErr(err)
	}
	return wait(ctx, s, svc.Stopped)
}

func wait(ctx context.Context, s *mgr.Service, want svc.State) error {
	for range 40 { // 10 s
		st, err := s.Query()
		if err != nil {
			return serviceErr(err)
		}
		if st.State == want {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(250 * time.Millisecond):
		}
	}
	return errors.New("le service ne répond pas")
}

func openDefender() error {
	return exec.Command(filepath.Join(filepath.Dir(system("")), "explorer.exe"), "windowsdefender:").Start()
}

type win32NetworkAdapterConfiguration struct {
	DefaultIPGateway     []string
	DNSServerSearchOrder []string
}

func gatewaysAndDNS() []string {
	var out []string
	cfgs, err := winwmi.Query[win32NetworkAdapterConfiguration]("Win32_NetworkAdapterConfiguration", "")
	if err != nil {
		return nil
	}
	for _, c := range cfgs {
		out = append(append(out, c.DefaultIPGateway...), c.DNSServerSearchOrder...)
	}
	return out
}
