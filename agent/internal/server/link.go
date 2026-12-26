package server

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// La liaison passe par SSH, la connexion chiffrée que presque tous les serveurs Linux ont déjà :
// rien à installer dessus, aucun port de plus à ouvrir.
//
// À la première fois, Hune entre avec ton mot de passe (ou la clé SSH de ce PC) et ajoute sa propre
// clé dans ~/.ssh/authorized_keys. Cette ligne porte « restrict » et « command= » : quoi que
// demande celui qui a la clé, le serveur ne lance que read.sh. Le mot de passe n'est jamais gardé.

//go:embed read.sh
var readScript string

const dialTimeout = 8 * time.Second

var (
	errAddress = errors.New("Écris l’adresse du serveur, par exemple 192.168.1.20.")
	errUser    = errors.New("Écris le nom d’utilisateur de ton serveur.")
	errOffline = errors.New("Serveur introuvable à cette adresse. Est-il allumé, et sur le même réseau que ce PC ?")
	errRefused = errors.New("Le serveur a refusé la connexion. Vérifie le nom d’utilisateur et le mot de passe.")
	errChanged = errors.New("Ce serveur n’a plus la même identité qu’avant. Si tu ne l’as pas réinstallé, ne va pas plus loin.")
	errInstall = errors.New("Hune est entré, mais n’a pas pu ajouter sa clé sur le serveur.")
	errKey     = errors.New("Hune a ajouté sa clé, mais le serveur ne l’accepte pas.")
	errKeyGone = errors.New("Le serveur n’accepte plus la clé de Hune. Relie-le à nouveau.")
	errSystem  = errors.New("Hune ne sait lire que les serveurs Linux.")
	errAnswer  = errors.New("Le serveur a répondu quelque chose que Hune ne comprend pas.")
)

// unknownHost : première rencontre avec ce serveur. La page montre son empreinte et demande l'accord,
// avant que le moindre mot de passe ne parte.
type unknownHost struct{ fingerprint string }

func (u *unknownHost) Error() string { return "unknown host " + u.fingerprint }

// userName : les noms d'utilisateur Linux. Le nom part dans une connexion, jamais dans une commande.
var userName = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$`)

// parseAddress accepte « 192.168.1.20 », « serveur:2222 », « moi@serveur » ou « ssh moi@serveur ».
func parseAddress(raw, user string) (addr, name string, err error) {
	raw = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(raw), "ssh "))
	raw = strings.TrimPrefix(raw, "ssh://")
	if u, rest, ok := strings.Cut(raw, "@"); ok {
		raw = rest
		if strings.TrimSpace(user) == "" {
			user = u
		}
	}
	host, port := raw, "22"
	if h, p, e := net.SplitHostPort(raw); e == nil {
		host, port = h, p
	}
	host = strings.Trim(host, "[]")
	n, e := strconv.Atoi(port)
	if host == "" || len(host) > 253 || strings.ContainsAny(host, " /\\\"'<>") || e != nil || n < 1 || n > 65535 {
		return "", "", errAddress
	}
	user = strings.TrimSpace(user)
	if !userName.MatchString(user) {
		return "", "", errUser
	}
	return net.JoinHostPort(host, port), user, nil
}

// dial ouvre la connexion. trust reçoit l'identité du serveur avant toute preuve d'identité de notre part.
func dial(ctx context.Context, addr, user string, auth []ssh.AuthMethod, algos []string, trust ssh.HostKeyCallback) (*ssh.Client, error) {
	d := net.Dialer{Timeout: dialTimeout, KeepAlive: 30 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, errOffline
	}
	_ = conn.SetDeadline(time.Now().Add(2 * dialTimeout)) // un serveur qui se tait ne bloque pas Hune
	c, chans, reqs, err := ssh.NewClientConn(conn, addr, &ssh.ClientConfig{User: user, Auth: auth, HostKeyCallback: trust, HostKeyAlgorithms: algos})
	if err != nil {
		_ = conn.Close()
		var unknown *unknownHost
		switch {
		case errors.As(err, &unknown):
			return nil, unknown
		case errors.Is(err, errChanged):
			return nil, errChanged
		case strings.Contains(err.Error(), "unable to authenticate"):
			return nil, errRefused
		}
		return nil, errOffline
	}
	_ = conn.SetDeadline(time.Time{})
	return ssh.NewClient(c, chans, reqs), nil
}

// firstTrust : à la première liaison, le serveur doit être connu de ce PC (known_hosts, rempli par
// la commande ssh) ou accepté par la personne, qui a vu son empreinte.
func firstTrust(accepted string, seen *ssh.PublicKey) ssh.HostKeyCallback {
	return func(host string, remote net.Addr, key ssh.PublicKey) error {
		*seen = key
		fingerprint := ssh.FingerprintSHA256(key)
		if home, err := os.UserHomeDir(); err == nil {
			if check, err := knownhosts.New(filepath.Join(home, ".ssh", "known_hosts")); err == nil {
				err := check(host, remote, key)
				var ke *knownhosts.KeyError
				if err == nil {
					return nil
				}
				if errors.As(err, &ke) {
					for _, k := range ke.Want { // même sorte de clé, mais une autre : ce n'est plus lui
						if k.Key.Type() == key.Type() {
							return errChanged
						}
					}
				}
				var revoked *knownhosts.RevokedError
				if errors.As(err, &revoked) {
					return errChanged
				}
			}
		}
		if accepted == fingerprint {
			return nil
		}
		return &unknownHost{fingerprint}
	}
}

// pinned : ensuite, seule la clé vue la première fois est acceptée.
func pinned(line string) (ssh.HostKeyCallback, []string, error) {
	key, _, _, _, err := ssh.ParseAuthorizedKey([]byte(line))
	if err != nil {
		return nil, nil, err
	}
	algos := []string{key.Type()}
	if key.Type() == ssh.KeyAlgoRSA {
		algos = []string{ssh.KeyAlgoRSASHA512, ssh.KeyAlgoRSASHA256}
	}
	want := string(key.Marshal())
	return func(_ string, _ net.Addr, got ssh.PublicKey) error {
		if string(got.Marshal()) != want {
			return errChanged
		}
		return nil
	}, algos, nil
}

// myAuth : les façons d'entrer la première fois. Les clés de ce PC d'abord, puis le mot de passe, qui
// peut aussi être celui d'une clé protégée.
func myAuth(password string) []ssh.AuthMethod {
	var out []ssh.AuthMethod
	var keys []ssh.Signer
	if home, err := os.UserHomeDir(); err == nil {
		for _, n := range []string{"id_ed25519", "id_ecdsa", "id_rsa"} {
			b, err := os.ReadFile(filepath.Join(home, ".ssh", n))
			if err != nil {
				continue
			}
			s, err := ssh.ParsePrivateKey(b)
			var locked *ssh.PassphraseMissingError
			if errors.As(err, &locked) && password != "" {
				s, err = ssh.ParsePrivateKeyWithPassphrase(b, []byte(password))
			}
			if err == nil {
				keys = append(keys, s)
			}
		}
	}
	if len(keys) > 0 {
		out = append(out, ssh.PublicKeys(keys...))
	}
	if password != "" {
		out = append(out, ssh.Password(password), ssh.KeyboardInteractive(func(_, _ string, questions []string, _ []bool) ([]string, error) {
			answers := make([]string, len(questions))
			for i := range answers {
				answers[i] = password
			}
			return answers, nil
		}))
	}
	return out
}

// link relie le serveur : entrer, ajouter la clé de Hune, puis vérifier qu'elle marche.
func link(ctx context.Context, address, user, password, accepted string) (config, error) {
	addr, user, err := parseAddress(address, user)
	if err != nil {
		return config{}, err
	}
	var seen ssh.PublicKey
	c, err := dial(ctx, addr, user, myAuth(password), nil, firstTrust(accepted, &seen))
	if err != nil {
		return config{}, err
	}
	defer c.Close()

	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return config{}, err
	}
	sshPub, err := ssh.NewPublicKey(pub)
	if err != nil {
		return config{}, err
	}
	block, err := ssh.MarshalPrivateKey(priv, "Hune")
	if err != nil {
		return config{}, err
	}
	b := make([]byte, 6)
	if _, err := rand.Read(b); err != nil {
		return config{}, err
	}
	id := "hune:" + hex.EncodeToString(b)
	cfg := config{Enabled: true, Address: addr, User: user, PrivateKey: string(pem.EncodeToMemory(block)),
		Host: strings.TrimSpace(string(ssh.MarshalAuthorizedKey(seen)))}

	if err := install(c, keyLine(sshPub, id)); err != nil {
		return config{}, err
	}
	// La preuve : un premier relevé, avec la nouvelle clé seulement.
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	ok := errors.New("ok")
	err = follow(ctx, cfg, func(map[string][]string) error { return ok })
	if errors.Is(err, ok) {
		return cfg, nil
	}
	uninstall(c, id) // ne pas laisser une clé qui ne sert à rien
	switch {
	case errors.Is(err, errRefused):
		return config{}, errKey
	case errors.Is(err, errSystem):
		return config{}, errSystem
	}
	return config{}, errAnswer
}

// keyLine : la ligne d'authorized_keys. Le script y est en base64 : ni guillemet ni retour à la ligne.
func keyLine(pub ssh.PublicKey, id string) string {
	script := base64.StdEncoding.EncodeToString([]byte(strings.ReplaceAll(readScript, "__ID__", id)))
	key := strings.TrimSpace(string(ssh.MarshalAuthorizedKey(pub)))
	return fmt.Sprintf(`restrict,command="echo %s | base64 -d | sh" %s %s`, script, key, id)
}

// run lance un petit script. Il arrive par l'entrée de sh : il marche quel que soit le terminal
// choisi sur le serveur.
func run(c *ssh.Client, script string) error {
	s, err := c.NewSession()
	if err != nil {
		return err
	}
	defer s.Close()
	s.Stdin = strings.NewReader(script)
	return s.Run("sh -s")
}

func install(c *ssh.Client, line string) error {
	err := run(c, `umask 077
mkdir -p "$HOME/.ssh" || exit 1
f="$HOME/.ssh/authorized_keys"
[ -s "$f" ] && [ -n "$(tail -c 1 "$f")" ] && echo >> "$f"
printf '%s\n' '`+line+`' >> "$f" || exit 1
`)
	if err != nil {
		return errInstall
	}
	return nil
}

func uninstall(c *ssh.Client, id string) {
	err := run(c, `f="$HOME/.ssh/authorized_keys"
t=$(mktemp) || exit 1
grep -v ' `+id+`$' "$f" > "$t"
[ $? -lt 2 ] && cat "$t" > "$f"
rm -f "$t"
`)
	if err != nil {
		log.Printf("serveur : clé non retirée : %v", err)
	}
}

func connect(ctx context.Context, cfg config) (*ssh.Client, error) {
	signer, err := ssh.ParsePrivateKey([]byte(cfg.PrivateKey))
	if err != nil {
		return nil, errKeyGone
	}
	trust, algos, err := pinned(cfg.Host)
	if err != nil {
		return nil, errKeyGone
	}
	return dial(ctx, cfg.Address, cfg.User, []ssh.AuthMethod{ssh.PublicKeys(signer)}, algos, trust)
}

// follow lit les relevés jusqu'à ce que la liaison se coupe, que ctx s'arrête, ou qu'on refuse un relevé.
func follow(ctx context.Context, cfg config, each func(parts map[string][]string) error) error {
	c, err := connect(ctx, cfg)
	if err != nil {
		return err
	}
	defer c.Close()
	stop := context.AfterFunc(ctx, func() { _ = c.Close() })
	defer stop()

	s, err := c.NewSession()
	if err != nil {
		return errAnswer
	}
	out, err := s.StdoutPipe()
	if err != nil {
		return errAnswer
	}
	if err := s.Start("read"); err != nil { // le serveur lance de toute façon read.sh
		return errAnswer
	}
	// Un serveur débranché ne dit rien : sans relevé pendant 20 s, on coupe.
	quiet := time.AfterFunc(4*every, func() { _ = c.Close() })
	defer quiet.Stop()

	lines := bufio.NewScanner(io.LimitReader(out, 1<<40))
	lines.Buffer(make([]byte, 0, 64<<10), 256<<10)
	parts, part, size := map[string][]string{}, "", 0
	for lines.Scan() {
		l := lines.Text()
		if size += len(l) + 1; size > 1<<20 { // un relevé fait quelques Ko
			return errAnswer
		}
		switch {
		case l == "@unsupported":
			return errSystem
		case l == "@end":
			quiet.Reset(4 * every)
			if err := each(parts); err != nil {
				return err
			}
			parts, part, size = map[string][]string{}, "", 0
		case strings.HasPrefix(l, "@"):
			part = l[1:]
			parts[part] = []string{}
		case part != "":
			parts[part] = append(parts[part], l)
		}
	}
	return errOffline
}

// forget demande au serveur d'effacer la clé de Hune.
func forget(ctx context.Context, cfg config) error {
	ctx, cancel := context.WithTimeout(ctx, 2*dialTimeout)
	defer cancel()
	c, err := connect(ctx, cfg)
	if err != nil {
		return err
	}
	defer c.Close()
	stop := context.AfterFunc(ctx, func() { _ = c.Close() })
	defer stop()
	s, err := c.NewSession()
	if err != nil {
		return errAnswer
	}
	out, _ := s.Output("forget")
	if !strings.Contains(string(out), "@forgotten") {
		return errAnswer
	}
	return nil
}
