# Relier son serveur ou son homelab à Hune

Ce tutoriel installe l'agent Hune sur un serveur Linux déjà en place (Debian, Ubuntu,
Linux Mint, Raspberry Pi OS…) pour le surveiller depuis ton PC : CPU, RAM, disques, services,
pare-feu et connexions SSH.

> **Tu veux seulement voir ses mesures à côté de celles de ton PC ?** Pas besoin de ce tutoriel :
> dans Hune, ouvre *Réglages › Comptes et services › Ton serveur*. Rien n'est à installer sur le serveur.

**Prérequis**

- un serveur Linux avec **systemd** (c'est le cas de presque toutes les distributions actuelles) ;
- un compte avec `sudo` sur ce serveur ;
- un accès **SSH** depuis ton PC (`ssh toi@ip-du-serveur` doit fonctionner).

Processeurs pris en charge : x86-64 (`amd64`) et ARM 64 bits (`arm64`, Raspberry Pi 4 et 5).

## 1. Installer l'agent

Sur le serveur :

```bash
curl -fsSLO https://raw.githubusercontent.com/hoyezkillian/hune/main/scripts/install-linux.sh
less install-linux.sh        # lis-le avant de le lancer en root (q pour quitter)
sudo bash install-linux.sh   # dernière version ; ou : sudo bash install-linux.sh v0.9.40
```

Le script se termine par « Hune tourne ». Il a :

1. téléchargé le binaire de la page Releases dans `/usr/local/bin/hune` ;
2. créé un utilisateur système `hune`, sans mot de passe ni shell, membre des groupes
   `adm` et `systemd-journal` (pour lire les connexions SSH et les `sudo` dans le journal) ;
3. installé et démarré le service `/etc/systemd/system/hune.service`.

> **Service systemd** : un programme que Linux lance au démarrage et relance s'il plante,
> sans que personne ne soit connecté.

Le service est durci : il ne peut rien modifier sur le système (`ProtectSystem=strict`,
`NoNewPrivileges`…). Son jeton d'accès est rangé dans `/var/lib/hune/token`,
lisible par lui seul.

## 2. Ouvrir le dashboard depuis ton PC

L'agent écoute **uniquement sur le serveur lui-même** (`127.0.0.1:8484`). C'est voulu : la page du
dashboard contient le jeton d'accès, et aucun autre appareil du réseau ne doit pouvoir la lire.

Depuis ton PC, on passe par un **tunnel SSH**, qui réutilise la sécurité de ta connexion SSH :

```powershell
ssh -N -L 8485:127.0.0.1:8484 toi@ip-du-serveur
```

Laisse cette fenêtre ouverte (elle n'affiche rien), puis ouvre **http://127.0.0.1:8485**.
On utilise `8485` côté PC parce que l'agent Windows occupe déjà `8484`.

> **Tunnel SSH** : `-L 8485:127.0.0.1:8484` veut dire « ce qui arrive sur le port 8485 de mon PC,
> envoie-le, chiffré, au port 8484 du serveur ». `-N` : ne pas ouvrir de terminal.

Pour raccourcir la commande, ajoute ceci à `%USERPROFILE%\.ssh\config` (Windows) ou `~/.ssh/config` :

```
Host serveur
    HostName ip-du-serveur
    User toi
    LocalForward 8485 127.0.0.1:8484
```

`ssh -N serveur` suffit alors.

**Depuis l'extérieur de la maison** : n'ouvre pas de port sur ta box. Installe plutôt un VPN
comme [Tailscale](https://tailscale.com) sur le serveur et sur ton PC, puis utilise le nom
Tailscale du serveur à la place de son IP dans la commande du tunnel.

## 3. Ce que l'agent voit sur Linux

| Carte | Source |
|---|---|
| CPU, RAM, disques, uptime | `/proc` |
| Composants | `/sys/class/dmi/id` et `/sys/block` |
| Services | `systemctl list-units` (seulement les services installés) |
| Pare-feu | `ufw`, `firewalld` ou `nftables`, s'ils sont installés |
| Connexions SSH et `sudo` | `journalctl` (sshd, sudo), 24 dernières heures |
| Ports ouverts, connexions | `/proc/net` |

Pour que la carte Pare-feu soit verte, active un pare-feu. Avec ufw :

```bash
sudo ufw default deny incoming
sudo ufw allow from 192.168.1.0/24 to any port 22 proto tcp   # SSH depuis ton réseau local
sudo ufw enable
```

Autorise bien SSH **avant** `ufw enable`, sinon ta session en cours est coupée.

## 4. Au quotidien

| Je veux… | Commande |
|---|---|
| Savoir s'il tourne | `systemctl status hune` |
| Voir ses messages | `journalctl -u hune -f` |
| Le relancer | `sudo systemctl restart hune` |
| Le mettre à jour | `sudo bash install-linux.sh` |
| Changer de jeton | `sudo rm /var/lib/hune/token && sudo systemctl restart hune` |

### Désinstaller

```bash
sudo systemctl disable --now hune
sudo rm /etc/systemd/system/hune.service /usr/local/bin/hune
sudo rm -rf /var/lib/hune
sudo userdel hune
sudo systemctl daemon-reload
```

## 5. Dépannage

| Problème | Piste |
|---|---|
| « Le service ne répond pas » à l'installation | `journalctl -u hune -n 50` |
| `address already in use` | un autre programme utilise 8484 : `sudo ss -ltnp \| grep 8484` |
| Le tunnel répond « connection refused » | l'agent est arrêté : `systemctl status hune` |
| La page ne charge pas sur 127.0.0.1:8485 | la fenêtre du tunnel a été fermée : relance `ssh -N -L …` |
| Journal vide sur la page HUNE Security | l'utilisateur `hune` doit être dans `adm` : relance le script d'installation |
| « Architecture non prise en charge » | seuls `x86_64` et `aarch64` ont un binaire |
