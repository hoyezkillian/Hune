package actions

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"os"
	"os/exec"
	"strings"
	"time"
)

// iptables oublie ses règles au redémarrage (ufw les garde, mais remettre la même est sans effet).
const blocksForgotten = true

func isDenied(err error) bool { return errors.Is(err, os.ErrPermission) }

func run(ctx context.Context, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	if err != nil {
		return string(out), fmt.Errorf("%s : %w (%s)", name, err, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}

func needAdmin() error {
	if os.Geteuid() != 0 {
		return ErrAdmin
	}
	return nil
}

func ufwActive(ctx context.Context) bool {
	_, err := run(ctx, "ufw", "version")
	if err != nil {
		return false
	}
	_, err = run(ctx, "systemctl", "is-active", "--quiet", "ufw")
	return err == nil
}

func iptables(ip netip.Addr) string {
	if ip.Is6() {
		return "ip6tables"
	}
	return "iptables"
}

// iptRules : rien n'entre depuis cette adresse (FORWARD : vers les conteneurs Docker), rien n'y va.
func iptRules(ip netip.Addr) [][]string {
	s := ip.String()
	return [][]string{{"INPUT", "-s", s, "-j", "DROP"}, {"FORWARD", "-s", s, "-j", "DROP"}, {"OUTPUT", "-d", s, "-j", "DROP"}}
}

func ufwRules(ip netip.Addr) [][]string {
	s := ip.String()
	return [][]string{{"deny", "from", s}, {"deny", "out", "to", s}}
}

func blockIP(ctx context.Context, ip netip.Addr) error {
	if err := needAdmin(); err != nil {
		return err
	}
	if ufwActive(ctx) {
		for _, r := range ufwRules(ip) {
			// prepend : avant les règles « allow », sinon elles gagnent
			if _, err := run(ctx, "ufw", append([]string{"prepend"}, r...)...); err != nil {
				return err
			}
		}
	} else {
		for _, r := range iptRules(ip) {
			if _, err := run(ctx, iptables(ip), append([]string{"-C"}, r...)...); err == nil {
				continue // déjà en place
			}
			if _, err := run(ctx, iptables(ip), append([]string{"-I"}, r...)...); err != nil {
				return err
			}
		}
	}
	_, _ = run(ctx, "ss", "-K", "dst", ip.String()) // coupe aussi les connexions déjà ouvertes, si possible
	return nil
}

func unblockIP(ctx context.Context, ip netip.Addr) error {
	if err := needAdmin(); err != nil {
		return err
	}
	if ufwActive(ctx) {
		for _, r := range ufwRules(ip) {
			if _, err := run(ctx, "ufw", append([]string{"delete"}, r...)...); err != nil {
				return err
			}
		}
	}
	if _, err := exec.LookPath(iptables(ip)); err != nil {
		return nil
	}
	for _, r := range iptRules(ip) {
		if _, err := run(ctx, iptables(ip), append([]string{"-C"}, r...)...); err != nil {
			continue // pas (ou plus) de règle
		}
		if _, err := run(ctx, iptables(ip), append([]string{"-D"}, r...)...); err != nil {
			return err
		}
	}
	return nil
}

func systemctl(ctx context.Context, verb, name string) error {
	if err := needAdmin(); err != nil {
		return err
	}
	_, err := run(ctx, "systemctl", "--no-ask-password", verb, "--", name+".service")
	return err
}

func startService(ctx context.Context, name string) error { return systemctl(ctx, "restart", name) }
func stopService(ctx context.Context, name string) error  { return systemctl(ctx, "stop", name) }

func firewallOn(context.Context, string) error { return ErrUnsupported }
func openDefender() error                      { return ErrUnsupported }

// gatewaysAndDNS lit la passerelle par défaut et les serveurs DNS.
func gatewaysAndDNS() []string {
	var out []string
	for _, args := range [][]string{{"-4", "route", "show", "default"}, {"-6", "route", "show", "default"}} {
		if s, err := run(context.Background(), "ip", args...); err == nil {
			out = append(out, after(s, "via")...)
		}
	}
	if b, err := os.ReadFile("/etc/resolv.conf"); err == nil {
		out = append(out, after(string(b), "nameserver")...)
	}
	return out
}

// after renvoie les mots qui suivent `key` ("default via 192.168.1.1 dev eth0" → 192.168.1.1).
func after(s, key string) []string {
	var out []string
	f := strings.Fields(s)
	for i := 0; i+1 < len(f); i++ {
		if f[i] == key {
			out = append(out, f[i+1])
		}
	}
	return out
}
