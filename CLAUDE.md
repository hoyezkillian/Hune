# CLAUDE.md

Ce fichier guide Claude (et tout contributeur) qui travaille dans ce dépôt.

## Le projet

**Hune** est un dashboard tout-en-un, auto-hébergé (nom officiel depuis le 17 déc. 2026, ex Dash-safety). La hune est la plateforme d'observation en haut du mât d'un navire : surveillance, vue d'ensemble. Le produit s'écrit « Hune » dans les phrases ; sur le CV et le portfolio : « Hune, dashboard tout-en-un ».
Objectif : un usage personnel, une vitrine pour le portfolio, puis plus tard un outil partageable ou vendable.

Modules (déclinaisons du nom ; dans le code, les dossiers gardent leur nom technique) :

1. **HUNE Security** (`security`) : surveillance des machines, alertes de connexion (SSH…), historique des événements, statut des services.
2. **HUNE Network** (`home`, ex Home Manager) : administration du PC ou d'un serveur Debian (CPU, RAM, disque, services, sauvegardes, alertes).
3. **HUNE Studio** (`stream`/`twitch`/`live`, ex Stream Manager) : Twitch, Mode Live, puis un outil de découpe de VOD.
4. **HUNE Gaming** (`gaming`, ex Gaming Tracker) : Steam, sessions de jeu, IA.
5. **HUNE Editor** (`editor`, v0.9.9) : découpe des VOD Twitch et des enregistrements OBS, musique de fond, export .mp4 (envoi YouTube/TikTok prévu plus tard).

Dans la barre latérale, les modules s'affichent en court (Security, Network, Studio, Gaming, Editor) sous la marque Hune ; les titres de page et les listes disent « HUNE Security », etc.

Renommage (v0.9.5) : `%AppData%\dash-safety` est déplacé vers `%AppData%\hune` au lancement (`agent/internal/appdir`), les variables `DASH_…` restent lues en secours de `HUNE_…` (`agent/internal/env`), les clés `localStorage` `dash…` sont recopiées en `hune…` (`web/src/core/storage.ts`), la release publie aussi des copies `dash-safety-<système>` pour que les anciennes versions trouvent leur mise à jour, et `scripts/install-linux.sh` reprend un ancien service `dash-safety`. Ne pas retirer ces ponts avant que toutes les installations soient passées à Hune.

## Stack

| Partie | Techno | Pourquoi |
|---|---|---|
| Agent + API | **Go** | Un seul binaire sans dépendances, léger, standard du monitoring (Docker, Prometheus) |
| Interface | **React + TypeScript** (Vite) | Écosystème riche, typage qui évite les erreurs |
| Base de données | SQLite au début | Rien à installer ; on passera à PostgreSQL si besoin |
| Déploiement | GitHub Pages (interface de démo), puis Docker sur un serveur Debian | |

## Structure visée

```
Hune/
├── agent/        # Go : collecte CPU/RAM/disque/services/connexions + API HTTP
├── web/          # React + TypeScript : le dashboard
├── docs/         # notes, schémas, décisions
└── CLAUDE.md
```

Chaque module (securite, home, stream, gaming) doit rester isolé dans son dossier, côté agent comme côté web, pour pouvoir en ajouter sans toucher aux autres.

## Feuille de route

1. **Fondations et interface** : structure du dépôt, dashboard avec données fictives, mise en ligne sur GitHub Pages (domaine .me).
2. **Agent Go en local** : lecture des métriques et des connexions, API JSON, branchement de l'interface sur les vraies données.
3. **Mise en ligne sur un serveur Debian** : Docker, HTTPS sur un sous-domaine, authentification.
4. **Alertes et historique** : événements stockés en base, notifications Discord ou e-mail.

## Comment travailler ici

- **Langue** : code, noms de variables et commits en anglais ; commentaires, docs et explications en français.
- **Pédagogie** : le propriétaire du projet apprend vite mais découvre Go et une partie de la stack. Explique chaque nouvelle notion brièvement, montre les commandes à lancer et pourquoi, et garde une structure claire.
- **Petits pas** : une fonctionnalité à la fois, qui marche et qui est testée, plutôt qu'un gros bloc d'un coup.
- **Sécurité d'abord** : c'est un outil de cybersécurité. Aucun secret (token, mot de passe, clé) dans le code ou les commits : utiliser des variables d'environnement et un `.env` ignoré par git. L'API ne doit jamais être exposée sans authentification.
- **Tests** : `go test ./...` côté agent, tests unitaires (Vitest) côté web pour la logique non triviale.

## Commandes

Interface (`web/`) :

- `npm install` puis `npm run dev` : serveur de dev sur http://localhost:5173
- `npm run lint`, `npm test` (Vitest) et `npm run build` : à faire passer avant chaque push (la CI lance lint et build)

Déploiement : chaque push sur `main` qui touche `web/` publie le site sur GitHub Pages (`.github/workflows/deploy-web.yml`).

Agent (`agent/`) :

- `go run ./cmd/hune` : lance l'agent sur 127.0.0.1:8484 et ouvre le dashboard embarqué (jeton dans `%AppData%\hune\token` sous Windows)
- `go vet ./...` et `go test ./...` : à faire passer avant chaque push (CI : `.github/workflows/agent.yml`)

Distribution : `scripts/build.sh` copie `web/dist` dans `agent/internal/webui/dist` (embarqué via `go:embed`) et produit un binaire unique par plateforme dans `dist/`. Un tag `v*` déclenche `.github/workflows/release.yml`, qui publie les binaires sur la page Releases. Le binaire sert l'interface sur http://127.0.0.1:8484, injecte le jeton dans la page (`window.__HUNE__`), puis ouvre une fenêtre de choix centrée à l'écran (`/launcher`, package `internal/launcher`) : « Application » (fenêtre `--app` agrandie sur tout l'écran, du navigateur par défaut s'il est Chromium, lu dans le registre, sinon Edge/Chrome ; profil à part `%AppData%\hune\browser`, sans compte ni synchro ; centrage et agrandissement refaits par l'API Windows dans `place_windows.go`, car un Edge/Chrome déjà lancé ignore `--window-position` et `--start-maximized`) ou « Navigateur ». Le propriétaire tient à ce choix : ne pas le retirer. Sous Windows, le .exe est compilé sans console (`-H windowsgui`) : icône près de l'horloge (`internal/tray`, API Windows directe : Ouvrir / Quitter), sorties rebranchées sur le terminal parent ou erreurs en boîte de dialogue (`internal/console`). Icône et infos du .exe : `agent/tools/winres` (générateur .syso en Go standard, lancé par `scripts/build.sh`, images `cmd/hune/winres/ico-*.png`). Les liens externes passent par `POST /api/open` (navigateur par défaut, depuis le PC seulement). Appli installable (PWA, `web/public/manifest.webmanifest`, `display_override: window-controls-overlay`) : bouton `components/InstallButton.tsx`, barre de titre Windows dessinée par `components/TitleBar.tsx`, couleur des boutons système via `theme-color` (mise à jour par `components/theme.ts`).

Synchronisation : le propriétaire veut que son PC (dossier `C:\Users\ghost\OneDrive\Documents\GitHub\Dash-safety`, nom local qui peut rester tel quel, via Remote Control) et GitHub restent alignés à chaque avancée : pousser sur `main`, puis faire `git pull` sur son PC et remplacer le .exe de son Bureau après chaque release.

DA : le vert (`--green`) est réservé aux indicateurs « en direct » ; le reste est en gris (`--ok`, `--accent`). Chaque page de l'outil a un décor ASCII (`components/AsciiBackdrop.tsx`, dessins dans le dossier du module). Mélange du portfolio khoyez.me (dépôt hoyezkillian.github.io, `assets/site.css` : couleurs, variante claire crème, accent vert `--green`, mono pour les repères, sections « [01] Titre ── ») et d'Hermes (dashu.dev : barre latérale à icônes, en-tête daté avec horloge, cartes arrondies avec titre + lien à droite, listes à barre de couleur, boutons blancs pleins, gros titre d'accueil). Réutiliser les variables de `web/src/index.css`.

Pages : sans hash, le site public affiche la page d'accueil (`modules/landing`) ; `#/overview`, `#/security`… affichent l'outil. Dans le .exe (mode agent), la racine ouvre directement l'outil.

Vue d'ensemble personnalisable : widgets dans `modules/overview/Widgets.tsx`, catalogue et agencement (ordre, demi/large, masqué) dans `modules/overview/layout.ts`, gardé dans le `localStorage` (`hune-overview-layout`). Pour un nouveau widget : l'ajouter au catalogue et à `render` dans `OverviewPage.tsx`. Accessibilité grand public : chaque page a une phrase `intro` sous son titre, chaque module de la barre latérale une ligne d'explication, et les états vides un petit dessin ASCII (`EmptyArt`) avec une action. Page Réglages (`modules/settings`, `#/settings`) : préférences d'affichage dans `core/prefs.ts` (taille des icônes 20/16/12, texte agrandi, explications du menu, animations, décors ASCII), gardées dans le `localStorage` (`hune-prefs`) et posées en attributs `data-*` sur `<html>` que `index.css` lit ; thème partagé via `components/theme.ts`.

Les pages ne lisent les données que via `web/src/core/api.ts` (`useSystem` pour les mesures, `useSecurity` pour le module Sécurité servi par `GET /api/security` (package `agent/internal/security` : connexions, ports, Defender/pare-feu via WMI, services, journal Windows via `wevtutil` qui exige le mode administrateur), `useHardware` pour la fiche des composants servie par `GET /api/hardware`, lue via WMI sous Windows dans `agent/internal/system/hardware_windows.go`). Sécurité, suite : la partie `detection` du rapport (`agent/internal/security/detect.go` : sources d'échecs de connexion, connexions suspectes, nouveaux ports, score de risque 0-100) ; l'historique en SQLite (`agent/internal/history`, pilote pur Go `modernc.org/sqlite`, 90 jours, servi par `GET /api/history?days=N`) ; les alertes Discord (`agent/internal/alerts`, webhook rangé dans `config.json` à côté du jeton ou dans `HUNE_DISCORD_WEBHOOK`, réglé via `GET/PUT /api/settings/alerts`, jamais renvoyé en entier) ; la relance en admin sous Windows (`POST /api/elevate`, package `internal/elevate`, verbe `runas`). Modules suivants (v0.7) : chaque module de l'agent implémente `api.Module` (méthode `Routes`) et garde ses fichiers à part. HUNE Network (`agent/internal/home` : processus gourmands, alertes CPU/RAM/disque envoyées dans l'historique et sur Discord, sauvegardes .zip planifiées dans `backups.json`, servi par `GET /api/home`, hook `useHome`). HUNE Studio (`agent/internal/twitch` : API Helix avec un jeton d'application, l'utilisateur crée son appli sur dev.twitch.tv ; secret dans `twitch.json`, sessions/planning/idées dans `twitch.db` ; `GET /api/twitch`, hook `useTwitch`). HUNE Gaming (`agent/internal/gaming` : lit Steam sur le disque (VDF), clé API Steam et YouTube optionnelles, IA branchable : « Automatique » par défaut (`ollama.go` : Ollama détecté sur localhost:11434, meilleur modèle installé choisi tout seul, téléchargement de `qwen2.5:7b` en un clic), `anthropic` (SDK Go, `claude-opus-5-5` par défaut), compatible OpenAI (LM Studio…) ou `off` ; `gaming.json` + `gaming.db` ; sessions de jeu détectées toutes seules dans `sessions.go` (registre `RunningAppID` de Steam sous Windows, sinon dossier du processus ; CPU/RAM + GPU via `nvidia-smi` ; FPS dans `fps.go` : PresentMon téléchargé tout seul depuis sa page Releases officielle, vérifié par SHA-256, rangé dans `tools/`, exige le mode admin) ; `GET /api/gaming`, hook `useGaming`). Brief du matin (`agent/internal/brief` : faits rassemblés par `cmd/hune/brief.go` depuis chaque module, texte simple ou rédigé par l'IA de HUNE Gaming, chaque jour à l'heure choisie, option Discord par webhook ; `brief.json` ; `GET /api/brief`, hook `useBrief`, carte `modules/brief/BriefCard.tsx` en tête de l'accueil). Mode Live (`agent/internal/live` : client obs-websocket v5 `obs.go` (lancer/arrêter le stream, images perdues), programmes gourmands proposés puis fermés au clic `procs.go` (liste protégée), bouton « Enregistrer » qui envoie titre et catégorie à Twitch sans lancer le live (`POST /api/live/channel`), annonce Discord #alerte-live, suivi toutes les 5 s et rapport après chaque live `report.go`, rapport Discord #recap-live ; `live.json` ; branché par `cmd/hune/live.go` ; `GET /api/live`, hook `useLive`, `modules/stream/LivePanel.tsx`). HUNE Editor (`agent/internal/editor` : VOD de la chaîne fournies par HUNE Studio via `cmd/hune/main.go`, téléchargées par yt-dlp dans `editor/vods`, enregistrements OBS lus dans un dossier (Vidéos par défaut), musiques (Musique), exports dans Vidéos\\Hune ; yt-dlp et ffmpeg (build GPL de BtbN, pour x264) pris dans le PATH ou téléchargés depuis leur page Releases GitHub et vérifiés par SHA-256, rangés dans `tools/` ; découpe = une entrée `-ss/-t` par morceau puis `concat`, réencodage H.264 (`cut.go`) ; la balise `<video>` lit le fichier via un ticket aléatoire de 12 h sur la route publique `/api/editor/stream/{ticket}` ; « Éditer » sur une VOD non téléchargée la lit en streaming (`stream.go` : adresse .m3u8 donnée par `yt-dlp -g`, aperçu 720p relayé par l'agent sur `/api/editor/hls/{ticket}/{fichier}`, lu par hls.js chargé à la demande), et l'export donne directement la liste de lecture d'origine à ffmpeg, qui ne télécharge que les morceaux gardés ; `editor.json` ; `GET /api/editor`, hook `useEditor`, `modules/editor` (morceaux gardés dans le `localStorage` `hune-editor-<id>`, textes dans `hune-editor-texts-<id>`) ; qualité au téléchargement (Originale/1080/720/480, `qualityFormats` de `cut.go`) ; textes à l'écran (`text.go` : fichier de sous-titres ASS dessiné par le filtre `subtitles` de ffmpeg (libass), lancé dans un dossier temporaire avec `hune.ass` et `fonts/` ; 8 polices libres dans `web/public/fonts` (réduites aux caractères latins, licences dans `LICENSES.txt`), lues par l'agent via `webui.Fonts()` ; aperçu sur le lecteur par `TextOverlay.tsx`, qui imite libass : même liste de polices dans `fonts.ts`, à garder identique à `Fonts` de `text.go`) ; transitions entre morceaux (`transition.go` : filtres `xfade` et `acrossfade`, les morceaux se chevauchent, d'où `offsets()` et `Duration()` qui en tiennent compte ; fondu au noir au début et à la fin ; choix gardé dans le `localStorage` `hune-editor-transition`) ; sous-titres automatiques (`captions.go` + `whisper.go` : son des morceaux extrait en .wav 16 kHz, whisper-cli de whisper.cpp téléchargé depuis sa page Releases (SHA-256 de GitHub) dans `tools/whisper/`, modèle base/small/large-v3-turbo-q5_0 depuis Hugging Face vérifié par le SHA-1 publié par whisper.cpp dans `tools/whisper-models/` ; mots regroupés en lignes, en temps de la vidéo d'origine ; `POST /api/editor/captions` puis `GET /api/editor/jobs/{id}/captions` ; modes phrase, mot surligné (karaoké) ou un mot à la fois, dessinés dans le même fichier ASS ; `CaptionPanel.tsx`, `localStorage` `hune-editor-captions-<id>` et `hune-editor-caption-style`)). Compte Twitch (OAuth, `agent/internal/twitch/oauth.go`, droit `channel:manage:broadcast`, retour sur la route publique `/api/twitch/auth/callback` via `api.PublicModule`, protégée par un state à usage unique). Les écritures passent par `send()` de `api.ts` ; en démo, `mockTwitch.ts`, `mockGaming.ts`, `mockBrief.ts` et `mockLive.ts`. Sans `VITE_API_URL` (dans `web/.env.local`), l'interface reste en mode démo (`mock.ts`), ce qui est le cas sur GitHub Pages. Avec, elle interroge l'agent. Les types JSON de `agent/internal/system/types.go` doivent rester identiques à `web/src/core/types.ts`.

Accès à distance (v0.8) : mode mot de passe (`agent/internal/auth` : empreinte bcrypt dans `auth.json`, créée par `hune -set-password`, sessions par cookie HttpOnly SameSite=Strict, blocage après 5 échecs). En ce mode, la page ne reçoit pas le jeton (`window.__HUNE__ = {login:true}`), l'interface affiche `modules/login`, et les écritures portent l'en-tête `X-Hune: 1` (anti-CSRF). L'agent refuse de démarrer s'il est joignable par le réseau (adresse non locale, `HUNE_ALLOWED_HOSTS` ou `HUNE_TRUST_PROXY`) sans mot de passe. HTTPS : Tailscale Serve (conseillé) ou Caddy dans Docker (`deploy/`), voir `docs/acces-a-distance.md`. Assistant de premier lancement : `modules/setup` (`#/setup`, réutilise les cartes de réglage des modules), proposé par la fenêtre de bienvenue `modules/setup/WelcomeDialog.tsx` à chaque démarrage tant que « Ne plus afficher au démarrage » n'est pas coché. Logo : `web/public/favicon.svg` (la hune d'un navire : plateforme en trapèze et mât coupé, blanc sur carré arrondi noir, sans vert, choisi le 21 déc. 2026), via `components/logo.ts` ; `icon-192/512.png` et `agent/cmd/hune/winres/ico-*.png` en sont des rendus. Animation d'entrée : `components/Splash.tsx` (les trois pièces du logo s'assemblent, une fois par visite via `sessionStorage`, passable d'un clic, coupée par le réglage Animations ou `prefers-reduced-motion`).
