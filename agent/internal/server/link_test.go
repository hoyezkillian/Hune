//go:build linux

package server

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

// sshServer : un petit serveur SSH, qui suit authorized_keys comme le vrai (« command= » compris).
// Il lance vraiment les commandes, avec home comme dossier personnel.
func sshServer(t *testing.T, home string) string {
	t.Helper()
	_, priv, _ := ed25519.GenerateKey(rand.Reader)
	hostKey, _ := ssh.NewSignerFromKey(priv)
	conf := &ssh.ServerConfig{
		PasswordCallback: func(c ssh.ConnMetadata, pw []byte) (*ssh.Permissions, error) {
			if c.User() == "killian" && string(pw) == "secret" {
				return &ssh.Permissions{}, nil
			}
			return nil, errors.New("no")
		},
		PublicKeyCallback: func(_ ssh.ConnMetadata, key ssh.PublicKey) (*ssh.Permissions, error) {
			rest, _ := os.ReadFile(filepath.Join(home, ".ssh", "authorized_keys"))
			for len(rest) > 0 {
				k, _, options, next, err := ssh.ParseAuthorizedKey(rest)
				if err != nil {
					break
				}
				rest = next
				if string(k.Marshal()) != string(key.Marshal()) {
					continue
				}
				p := &ssh.Permissions{Extensions: map[string]string{}}
				for _, o := range options {
					if c, ok := strings.CutPrefix(o, `command="`); ok {
						p.Extensions["command"] = strings.TrimSuffix(c, `"`)
					}
				}
				return p, nil
			}
			return nil, errors.New("no")
		},
	}
	conf.AddHostKey(hostKey)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go serve(c, conf, home)
		}
	}()
	return ln.Addr().String()
}

func serve(c net.Conn, conf *ssh.ServerConfig, home string) {
	sc, chans, reqs, err := ssh.NewServerConn(c, conf)
	if err != nil {
		return
	}
	go ssh.DiscardRequests(reqs)
	for nc := range chans {
		ch, chReqs, err := nc.Accept()
		if err != nil {
			return
		}
		go func() {
			for r := range chReqs {
				if r.Type != "exec" {
					_ = r.Reply(false, nil)
					continue
				}
				var asked struct{ Command string }
				_ = ssh.Unmarshal(r.Payload, &asked)
				cmd := asked.Command
				if forced := sc.Permissions.Extensions["command"]; forced != "" {
					cmd = forced
				}
				_ = r.Reply(true, nil)
				x := exec.Command("sh", "-c", cmd)
				x.Env = append(os.Environ(), "HOME="+home, "SSH_ORIGINAL_COMMAND="+asked.Command)
				x.Stdout = ch
				x.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
				in, _ := x.StdinPipe()
				go func() { _, _ = io.Copy(in, ch); _ = in.Close() }()
				if x.Start() != nil {
					return
				}
				go func() { _ = sc.Wait(); _ = syscall.Kill(-x.Process.Pid, syscall.SIGKILL) }()
				code := 0
				if x.Wait() != nil {
					code = 1
				}
				_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ C uint32 }{uint32(code)}))
				_ = ch.Close()
			}
		}()
	}
}

func call(t *testing.T, m *Module, method, body string) (int, string) {
	t.Helper()
	mux := http.NewServeMux()
	m.Routes(func(p string, h http.HandlerFunc) { mux.HandleFunc(p, h) })
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest(method, "/api/server", strings.NewReader(body)))
	return w.Code, w.Body.String()
}

func until(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(30 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatalf("toujours pas : %s", what)
}

func TestLinkReadHideRemove(t *testing.T) {
	t.Setenv("HOME", t.TempDir()) // ce PC : ni clé, ni serveur connu
	home := t.TempDir()
	mine := "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGmmm0Pb0Pm0Pb0Pm0Pb0Pm0Pb0Pm0Pb0Pm0Pb0Pm0Pb moi" // sans retour à la ligne
	keys := filepath.Join(home, ".ssh", "authorized_keys")
	_ = os.MkdirAll(filepath.Dir(keys), 0o700)
	_ = os.WriteFile(keys, []byte(mine), 0o600)
	addr := sshServer(t, home)

	path := filepath.Join(t.TempDir(), "server.json")
	m, err := New(path)
	if err != nil {
		t.Fatal(err)
	}
	m.Run(t.Context())
	if _, ok := m.Machine(); ok {
		t.Fatal("une machine sans serveur relié")
	}
	form := func(pw, print string) string {
		return fmt.Sprintf(`{"address":%q,"user":"killian","password":%q,"fingerprint":%q}`, addr, pw, print)
	}

	// Serveur jamais vu : son empreinte d'abord, et rien n'a été écrit.
	code, body := call(t, m, "POST", form("secret", ""))
	if code != 200 || !strings.Contains(body, "SHA256:") {
		t.Fatalf("empreinte attendue : %d %s", code, body)
	}
	print := strings.Split(body, `"`)[3]
	if code, body = call(t, m, "POST", form("faux", print)); code != http.StatusBadGateway || !strings.Contains(body, "refusé") {
		t.Fatalf("mauvais mot de passe : %d %s", code, body)
	}
	if b, _ := os.ReadFile(keys); string(b) != mine {
		t.Fatalf("authorized_keys changé trop tôt : %s", b)
	}
	if code, body = call(t, m, "POST", form("secret", print)); code != 200 {
		t.Fatalf("liaison : %d %s", code, body)
	}
	b, _ := os.ReadFile(keys)
	if !strings.HasPrefix(string(b), mine+"\nrestrict,command=") {
		t.Fatalf("authorized_keys : %s", b)
	}
	if len(b) > 8000 {
		t.Errorf("ligne trop longue pour un vieux serveur SSH : %d", len(b))
	}
	if saved, _ := os.ReadFile(path); strings.Contains(string(saved), "secret") {
		t.Error("le mot de passe a été gardé")
	}
	if _, body = call(t, m, "GET", ""); strings.Contains(body, "PRIVATE") {
		t.Error("la clé sort par l'API")
	}

	until(t, "en ligne", func() bool { mc, ok := m.Machine(); return ok && mc.Online })
	mt, ok := m.Metrics()
	if !ok || mt.RAMTotalGB <= 0 || mt.MachineID != machineID || mt.Processes == 0 {
		t.Errorf("mesures : %+v", mt)
	}

	// La clé ne sait faire que lire, quoi qu'on lui demande.
	c, err := connect(t.Context(), m.cfg)
	if err != nil {
		t.Fatal(err)
	}
	s, _ := c.NewSession()
	out, _ := s.StdoutPipe()
	_ = s.Start("touch " + filepath.Join(home, "pirate"))
	first := make([]byte, 4)
	_, _ = io.ReadFull(out, first)
	_ = c.Close()
	if string(first) != "@cpu" {
		t.Errorf("autre chose que la lecture : %q", first)
	}
	if _, err := os.Stat(filepath.Join(home, "pirate")); err == nil {
		t.Error("une commande libre a été lancée")
	}

	// Masqué : plus de machine, mais toujours relié. Un redémarrage de Hune le retrouve.
	call(t, m, "PUT", `{"enabled":false}`)
	if _, ok := m.Machine(); ok || !m.state().Linked {
		t.Error("masqué, il devrait disparaître et rester relié")
	}
	call(t, m, "PUT", `{"enabled":true}`)
	again, err := New(path)
	if err != nil || !again.state().Linked || !again.state().Enabled {
		t.Fatalf("après redémarrage : %+v %v", again.state(), err)
	}

	if code, body = call(t, m, "DELETE", ""); code != 200 || !strings.Contains(body, `"keyLeft":false`) {
		t.Fatalf("retirer : %d %s", code, body)
	}
	if b, _ := os.ReadFile(keys); string(b) != mine+"\n" {
		t.Errorf("authorized_keys après : %q", b)
	}
	if _, err := os.Stat(path); err == nil {
		t.Error("server.json est resté")
	}
}

func TestPinnedIdentity(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	home := t.TempDir()
	addr := sshServer(t, home)
	_, err := link(t.Context(), addr, "killian", "secret", "")
	var u *unknownHost
	if !errors.As(err, &u) {
		t.Fatal(err)
	}
	cfg, err := link(t.Context(), addr, "killian", "secret", u.fingerprint)
	if err != nil {
		t.Fatal(err)
	}
	cfg.Address = sshServer(t, home) // un autre serveur prend sa place, avec les mêmes comptes
	if err := follow(t.Context(), cfg, func(map[string][]string) error { return nil }); !errors.Is(err, errChanged) {
		t.Errorf("faux serveur accepté : %v", err)
	}
}

func TestParseAddress(t *testing.T) {
	for _, c := range [][4]string{
		{"192.168.1.37", "killian", "192.168.1.37:22", "killian"},
		{" ssh killian@acer-serveur ", "", "acer-serveur:22", "killian"},
		{"acer:2222", "k", "acer:2222", "k"},
		{"[fe80::1]", "k", "[fe80::1]:22", "k"},
	} {
		addr, user, err := parseAddress(c[0], c[1])
		if err != nil || addr != c[2] || user != c[3] {
			t.Errorf("%q : %q %q %v", c[0], addr, user, err)
		}
	}
	for _, bad := range [][2]string{{"", "k"}, {"http://x/y", "k"}, {"a b", "k"}, {"acer:99999", "k"}, {"acer", ""}, {"acer", "k; rm"}} {
		if _, _, err := parseAddress(bad[0], bad[1]); err == nil {
			t.Errorf("accepté : %q", bad)
		}
	}
}

// TestRealServer : HUNE_TEST_SSH=moi@192.168.1.20 HUNE_TEST_SSH_PASSWORD=… go test ./internal/server -run RealServer -v
// Relie un vrai serveur, lit deux relevés, puis retire la clé.
func TestRealServer(t *testing.T) {
	target := os.Getenv("HUNE_TEST_SSH")
	if target == "" {
		t.Skip("HUNE_TEST_SSH absent")
	}
	ctx, cancel := context.WithTimeout(t.Context(), time.Minute)
	defer cancel()
	pw := os.Getenv("HUNE_TEST_SSH_PASSWORD")
	cfg, err := link(ctx, target, "", pw, "")
	var u *unknownHost
	if errors.As(err, &u) {
		cfg, err = link(ctx, target, "", pw, u.fingerprint)
	}
	if err != nil {
		t.Fatal(err)
	}
	r, done := newReader(), errors.New("done")
	err = follow(ctx, cfg, func(p map[string][]string) error {
		if r.add(p, time.Now()) {
			return done
		}
		return nil
	})
	t.Logf("%+v\n%+v", r.machine, r.metrics)
	if !errors.Is(err, done) {
		t.Error(err)
	}
	if err := forget(ctx, cfg); err != nil {
		t.Errorf("retirer : %v", err)
	}
}
