# agent : le programme Go qui surveille une machine

L'agent mesure la machine où il tourne (CPU, RAM, disques, uptime) toutes les 2 secondes
et expose ces mesures en JSON. L'interface (`web/`) les affiche.

> Pour **utiliser** Hune, pas besoin de tout ça : télécharge le binaire sur la page Releases (voir le README principal).
> Cette page sert à **développer** l'agent.

## Installer Go (une seule fois)

Windows : `winget install GoLang.Go`, puis **ferme et rouvre PowerShell**. Vérifie avec `go version`.

## Lancer l'agent

```powershell
cd agent
go run ./cmd/hune
```

L'agent ouvre le navigateur sur http://127.0.0.1:8484. Si l'interface n'a pas été embarquée
(cas de `go run` sans `scripts/build.sh`), cette adresse affiche un message ; utilise alors `npm run dev` dans `web/` (voir ci-dessous).

Au premier lancement, l'agent crée un **jeton secret** dans ton dossier de configuration
(Windows : `%AppData%\hune\token`). Il n'est jamais dans le dépôt.

## Brancher l'interface dessus

1. Copie `web/.env.example` en `web/.env.local`.
2. Colle le jeton (contenu du fichier `%AppData%\hune\token`) après `VITE_API_TOKEN=`.
3. Relance `npm run dev` dans `web/` (Vite ne relit `.env.local` qu'au démarrage).

En bas à gauche du dashboard, « Connecté à l'agent » remplace « Mode démo ».
Les cartes marquées **démo** (services, événements, sauvegardes) seront branchées aux prochaines étapes.

## Les routes de l'API

| Route | Jeton ? | Renvoie |
|---|---|---|
| `GET /api/health` | non | `{"status":"ok"}` si l'agent tourne |
| `GET /api/machines` | oui | la machine (nom, OS, IP, uptime) |
| `GET /api/metrics` | oui | CPU, RAM, disques et l'historique des 60 dernières secondes |
| `POST /api/launch?mode=app\|web` | oui | ouvre le dashboard en fenêtre d'application ou dans le navigateur |
| `GET /api/hardware` | oui | fiche des composants (WMI sous Windows) |
| `GET /api/security` | oui | rapport de sécurité : connexions, ports, protection, services, journal, détection et score de risque |
| `GET /api/history?days=7` | oui | événements gardés en base SQLite (1 à 90 jours) |
| `GET` / `PUT /api/settings/alerts` | oui | réglages des alertes, téléphone et Discord (le webhook n'est jamais renvoyé en entier) |
| `GET /api/settings/alerts/phone` | oui | code secret pour relier un téléphone (ntfy) |
| `POST /api/settings/alerts/test` | oui | envoie un message d'essai sur Discord |
| `POST /api/elevate` | oui | relance l'agent en administrateur (Windows, fenêtre UAC) |
| `GET /api/home` | oui | HUNE Network : programmes gourmands, seuils d'alerte, sauvegardes |
| `POST /api/home/backups`, `DELETE /api/home/backups/{id}`, `POST /api/home/backups/{id}/run` | oui | créer, retirer, lancer une sauvegarde .zip |
| `GET /api/twitch`, `PUT /api/twitch/settings` | oui | HUNE Studio : chaîne, live, VOD, clips, planning Twitch, sessions, plans, idées (le secret Twitch n'est jamais renvoyé) |
| `POST`/`DELETE /api/twitch/plans`, `POST`/`PUT`/`DELETE /api/twitch/ideas` | oui | planning perso et boîte à idées |
| `GET /api/gaming`, `PUT /api/gaming/settings` | oui | HUNE Gaming : bibliothèque Steam, objectifs, builds, tutos (les clés ne sont jamais renvoyées) |
| `GET /api/gaming/games/{appid}/achievements` | oui | succès Steam d'un jeu (clé API Steam requise) |
| `POST /api/gaming/search`, `POST /api/gaming/tutorials` | oui | recherche de tutos (builds, YouTube, guides Steam) et tuto écrit par l'IA branchée |
| `POST`/`PUT`/`DELETE /api/gaming/goals`, `POST`/`DELETE /api/gaming/notes`, `DELETE /api/gaming/tutorials/{id}` | oui | objectifs, builds et notes, tutos gardés |
| `GET /api/care/diagnosis` | oui | Mon PC : pourquoi le PC est lent |
| `GET /api/toolbox`, routes `/api/toolbox/…` | oui | Outils : fichiers déposés, conversions, PDF, lien vidéo, capture, rangement des téléchargements |
| `GET /api/modes`, `PUT /api/modes/{id}`, `POST /api/modes/{id}/run` | oui | modes Jeu, Travail et Soirée |
| `GET /api/live`, routes `/api/live/obs/…` | oui | Mode Live et scènes OBS |
| `GET /api/twitch/chat?v=<version>` | oui | chat Twitch, attend une nouveauté 25 s au plus |
| `GET /api/editor`, routes `/api/editor/…` | oui | HUNE Editor : vidéos, exports, sous-titres, envoi YouTube et TikTok |
| `GET /api/clips`, `PUT /api/clips/{id}` | oui | clips proposés après un live |
| `GET` / `PUT /api/shortcuts` | oui | raccourcis clavier et Stream Deck |
| `GET` / `PUT /api/autostart` | oui | démarrage avec Windows |
| `GET` / `POST /api/actions` | oui | agir depuis une alerte (bloquer une adresse, fermer un programme…) |
| `POST /api/scam/links`, `POST /api/scam/read` | oui | vérificateur d'arnaque : liens, relecture par l'IA locale |

Le jeton s'envoie dans l'en-tête `Authorization: Bearer <jeton>`.

## Sécurité

- Par défaut l'agent n'écoute que sur `127.0.0.1` : **seul ton PC** peut le joindre.
- Toutes les routes de données exigent le jeton ; sans lui, réponse `401`.
- Seul `http://localhost:5173` (l'interface en dev) a le droit de l'appeler depuis un autre site (CORS).
- L'en-tête `Host` doit être `localhost` ou `127.0.0.1` : ça bloque l'attaque « DNS rebinding », où un site piégé ferait pointer son nom vers ton PC pour lire la page.

## Réglages (variables d'environnement, toutes optionnelles)

Avant le renommage en Hune, ces variables commençaient par `DASH_` : les anciens noms sont encore lus en secours (`internal/env`).

| Variable | Défaut | Rôle |
|---|---|---|
| `HUNE_ADDR` | `127.0.0.1:8484` | adresse d'écoute |
| `HUNE_TOKEN` | *(fichier)* | impose un jeton au lieu du fichier |
| `HUNE_TOKEN_FILE` | `<config utilisateur>/hune/token` | où lire / créer le jeton |
| `HUNE_ALLOWED_ORIGINS` | `http://localhost:5173` | sites autorisés, séparés par des virgules |
| `HUNE_NO_BROWSER` | *(vide)* | `1` pour ne rien ouvrir au démarrage |
| `HUNE_OPEN` | *(vide)* | `app` ou `web` pour sauter la fenêtre de choix |
| `HUNE_DATA_DIR` | dossier du jeton | où ranger `history.db` (historique) et `config.json` (réglages des alertes) |
| `HUNE_DISCORD_WEBHOOK` | *(vide)* | webhook Discord des alertes ; sinon réglé depuis la page HUNE Security |
| `HUNE_TWITCH_CLIENT_ID`, `HUNE_TWITCH_CLIENT_SECRET` | *(vide)* | application Twitch ; sinon réglée depuis la page HUNE Studio |
| `HUNE_STEAM_PATH` | *(auto)* | dossier de Steam s'il n'est pas trouvé tout seul (registre Windows, emplacements habituels) |
| `HUNE_ALLOWED_HOSTS` | *(vide)* | noms de domaine acceptés en plus de localhost (accès via Caddy ou Tailscale Serve) ; exige un mot de passe |
| `HUNE_TRUST_PROXY` | *(vide)* | `1` derrière un proxy : l'IP du visiteur est lue dans `X-Forwarded-For` ; exige un mot de passe |
| `HUNE_PASSWORD_HASH` | *(vide)* | empreinte bcrypt du mot de passe, sinon lue dans `auth.json` (créé par `hune -set-password`) |

**Mode mot de passe** : dès qu'un mot de passe existe, la page ne contient plus le jeton et affiche un écran de connexion (`POST /api/login`, cookie de session 12 h, blocage 15 min après 5 échecs, échecs enregistrés dans l'historique). L'agent refuse de démarrer s'il est joignable par le réseau sans mot de passe. Voir [docs/acces-a-distance.md](../docs/acces-a-distance.md).

Fichiers rangés dans `HUNE_DATA_DIR` (lisibles par toi seul) : `history.db`, `config.json` (Discord), `backups.json`, `twitch.json` + `twitch.db`, `gaming.json` + `gaming.db`. Les `.json` contiennent des secrets (webhook, secret Twitch, clés API) : ne les partage pas.

## Organisation du code

```
agent/
├── cmd/hune/main.go           # point d'entrée : config, jeton, démarrage du serveur
└── internal/
    ├── system/                # lecture de la machine (via la librairie gopsutil)
    │   ├── collector.go       # mesure en boucle et garde la dernière mesure
    │   ├── history.go         # garde les N dernières valeurs pour les graphiques
    │   └── types.go           # forme des données (= web/src/core/types.ts)
    ├── api/server.go          # routes HTTP, vérification du jeton, CORS, contrôle du Host
    ├── home/                  # HUNE Network : processus gourmands, alertes de ressources, sauvegardes .zip
    ├── twitch/                # HUNE Studio : API Helix, sessions de live, planning, idées (twitch.db)
    ├── gaming/                # HUNE Gaming : fichiers Steam (VDF), API Steam/YouTube, IA branchable (gaming.db)
    ├── httpx/, sqlitedb/      # petites aides partagées (réponses JSON, ouverture d'une base SQLite)
    ├── appdir/                # dossier des réglages (%AppData%\hune), reprend l'ancien dossier dash-safety
    ├── env/                   # variables HUNE_…, avec repli sur les anciennes DASH_…
    ├── webui/webui.go         # interface embarquée dans le binaire (go:embed)
    └── launcher/              # fenêtre de choix « Application / Navigateur » au démarrage
        ├── browser.go         # trouve Edge/Chrome, ouvre une fenêtre --app ou le navigateur
        └── page.go            # la page de la fenêtre de choix
```

`internal/` veut dire que ces paquets ne peuvent être importés que par ce module : c'est une règle de Go.

## Tests

```powershell
go test ./...
```
