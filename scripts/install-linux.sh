#!/usr/bin/env bash
# Installe l'agent Hune comme service systemd sur un serveur Linux (Debian, Ubuntu, Linux Mint…).
#
# Usage (sur le serveur) :
#   curl -fsSLO https://raw.githubusercontent.com/hoyezkillian/hune/main/scripts/install-linux.sh
#   less install-linux.sh          # toujours lire un script avant de le lancer en root
#   sudo bash install-linux.sh           # dernière version
#   sudo bash install-linux.sh v0.9.40    # ou une version précise
#   sudo HUNE_ALLOWED_HOSTS=hune.exemple.me bash install-linux.sh
#                                        # accès à distance derrière Caddy ou Tailscale Serve
#                                        # (voir docs/acces-a-distance.md : mot de passe obligatoire)
#
# Ce que fait le script :
#   1. télécharge le binaire de la page Releases dans /usr/local/bin/hune
#   2. crée un utilisateur système « hune » (sans mot de passe, sans shell)
#      membre des groupes adm et systemd-journal pour lire le journal (connexions SSH, sudo)
#   3. installe le service /etc/systemd/system/hune.service et le démarre
#      (une ancienne installation « dash-safety » est reprise : jeton et historique gardés)
#
# L'agent écoute sur 127.0.0.1:8484 uniquement : on y accède depuis un autre PC par un tunnel SSH
# (voir docs/relier-un-serveur.md). Le jeton est rangé dans /var/lib/hune/token.
set -euo pipefail

REPO="hoyezkillian/hune"
VERSION="${1:-latest}"
BIN=/usr/local/bin/hune
UNIT=/etc/systemd/system/hune.service
SVC_USER=hune

if [[ $EUID -ne 0 ]]; then
  echo "Lance ce script avec sudo : sudo bash $0 $*" >&2
  exit 1
fi

case "$(uname -m)" in
  x86_64) ARCH=amd64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) echo "Architecture non prise en charge : $(uname -m)" >&2; exit 1 ;;
esac

if [[ "$VERSION" == latest ]]; then
  URL="https://github.com/${REPO}/releases/latest/download/hune-linux-${ARCH}"
else
  URL="https://github.com/${REPO}/releases/download/${VERSION}/hune-linux-${ARCH}"
fi

echo "> téléchargement de ${URL}"
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP"
install -m 0755 "$TMP" "$BIN"

# Ancienne installation sous le nom Dash-safety : on la remplace par Hune en gardant
# le jeton, l'historique et les réglages (/var/lib/dash-safety devient /var/lib/hune).
OLD=/etc/systemd/system/dash-safety.service
if [[ -f "$OLD" ]]; then
  echo "> passage de Dash-safety à Hune"
  systemctl disable --now dash-safety >/dev/null 2>&1 || true
  if [[ -z "${HUNE_ALLOWED_HOSTS:-}" && -f "$OLD.d/acces-distant.conf" ]]; then
    HUNE_ALLOWED_HOSTS="$(sed -n 's/^Environment=DASH_ALLOWED_HOSTS=//p' "$OLD.d/acces-distant.conf")"
  fi
  rm -rf "$OLD" "$OLD.d" /usr/local/bin/dash-safety
  if [[ -d /var/lib/dash-safety && ! -e /var/lib/hune ]]; then
    mv /var/lib/dash-safety /var/lib/hune
  fi
  if id dash-safety &>/dev/null && ! id "$SVC_USER" &>/dev/null; then
    usermod -l "$SVC_USER" dash-safety
    if getent group dash-safety >/dev/null; then groupmod -n "$SVC_USER" dash-safety; fi
  fi
fi

echo "> utilisateur ${SVC_USER}"
if ! id "$SVC_USER" &>/dev/null; then
  useradd --system --no-create-home --shell /usr/sbin/nologin "$SVC_USER"
fi
for group in adm systemd-journal; do
  getent group "$group" >/dev/null && usermod -aG "$group" "$SVC_USER"
done

echo "> service systemd"
cat > "$UNIT" <<'EOF'
[Unit]
Description=Hune agent (dashboard de surveillance)
Documentation=https://github.com/hoyezkillian/hune
After=network-online.target
Wants=network-online.target

[Service]
User=hune
Group=hune
SupplementaryGroups=adm systemd-journal
# Local uniquement : on passe par un tunnel SSH pour y accéder depuis un autre PC.
Environment=HUNE_ADDR=127.0.0.1:8484
Environment=HUNE_NO_BROWSER=1
Environment=HUNE_TOKEN_FILE=/var/lib/hune/token
ExecStart=/usr/local/bin/hune
Restart=on-failure
RestartSec=5

# /var/lib/hune, créé par systemd et lisible par le service seul
StateDirectory=hune
StateDirectoryMode=0700

# Durcissement : le service ne peut rien modifier sur le système
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
PrivateDevices=yes
ProtectControlGroups=yes
ProtectKernelModules=yes
RestrictSUIDSGID=yes
LockPersonality=yes

[Install]
WantedBy=multi-user.target
EOF

# Accès à distance : le domaine servi par Caddy / Tailscale, et l'IP du visiteur lue
# dans X-Forwarded-For (l'agent ne voit sinon que 127.0.0.1, l'adresse du proxy).
DROPIN=/etc/systemd/system/hune.service.d/acces-distant.conf
if [[ -n "${HUNE_ALLOWED_HOSTS:-}" ]]; then
  if [[ ! "$HUNE_ALLOWED_HOSTS" =~ ^[A-Za-z0-9.,-]+$ ]]; then
    echo "HUNE_ALLOWED_HOSTS : seulement des noms de domaine séparés par des virgules." >&2
    exit 1
  fi
  echo "> accès à distance pour ${HUNE_ALLOWED_HOSTS}"
  mkdir -p "$(dirname "$DROPIN")"
  printf '[Service]\nEnvironment=HUNE_ALLOWED_HOSTS=%s\nEnvironment=HUNE_TRUST_PROXY=1\n' "$HUNE_ALLOWED_HOSTS" > "$DROPIN"
fi

# Avec l'accès à distance, l'agent refuse de démarrer sans mot de passe : on le demande ici.
if [[ -f "$DROPIN" && ! -f /var/lib/hune/auth.json ]]; then
  echo "> mot de passe de connexion (accès à distance)"
  install -d -o "$SVC_USER" -g "$SVC_USER" -m 0700 /var/lib/hune
  sudo -u "$SVC_USER" HUNE_TOKEN_FILE=/var/lib/hune/token "$BIN" -set-password < /dev/tty
fi

systemctl daemon-reload
systemctl enable hune >/dev/null
systemctl restart hune
sleep 2

if curl -fsS http://127.0.0.1:8484/api/health >/dev/null; then
  echo
  echo "  Hune tourne : systemctl status hune"
  echo "  Accès depuis ton PC : ssh -N -L 8485:127.0.0.1:8484 <toi>@<ip-du-serveur>"
  echo "  puis http://127.0.0.1:8485"
else
  echo "Le service ne répond pas. Regarde : journalctl -u hune -n 50" >&2
  exit 1
fi
