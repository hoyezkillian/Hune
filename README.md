# Hune

Un dashboard tout-en-un et auto-hébergé : la cybersécurité de ta machine et de ton réseau, ton serveur, ta chaîne Twitch et tes jeux, dans une seule appli.

La **hune**, c'est la plateforme en haut du mât d'un navire, d'où l'on surveille tout l'horizon : un poste d'observation qui donne une vue d'ensemble. Hune se décline en quatre modules :

| Module | Rôle |
|---|---|
| **HUNE Security** | connexions, ports, antivirus, pare-feu, journal, score de risque, alertes Discord |
| **HUNE Network** | processeur, mémoire, disques, réseau, programmes gourmands, sauvegardes |
| **Mon PC** | « Pourquoi mon PC rame ? » et « Nettoyer mon PC » (fichiers temporaires, vieux téléchargements, doublons) |
| **HUNE Studio** | chaîne Twitch, planning, idées, Mode Live avec OBS |
| **HUNE Gaming** | bibliothèque Steam, sessions de jeu avec FPS, objectifs, tutos par IA |

**Démo en ligne (données fictives) : [hoyezkillian.github.io/Hune](https://hoyezkillian.github.io/Hune/)**

![Vue d'ensemble personnalisable : score de sécurité, espace disque, alertes et choses à traiter](web/public/captures/overview.jpg)

| HUNE Security | HUNE Network |
|---|---|
| ![Page Sécurité : score de risque, force brute, ports exposés](web/public/captures/security.jpg) | ![Page HUNE Network : processeur, mémoire et réseau en direct](web/public/captures/home.jpg) |

| Mode Live | HUNE Gaming |
|---|---|
| ![Mode Live : OBS, programmes gourmands, titre et catégorie du live](web/public/captures/live.jpg) | ![HUNE Gaming : sessions de jeu avec FPS, CPU et GPU](web/public/captures/gaming.jpg) |

## Utiliser Hune (sans rien installer)

1. Va sur la page [**Releases**](https://github.com/hoyezkillian/Hune/releases/latest).
2. Télécharge le fichier de ton système (Windows : `Hune.exe`).
3. Double-clique dessus : une petite fenêtre te demande comment l'ouvrir.
   - **Application** : le dashboard s'ouvre dans sa propre fenêtre, comme un logiciel (avec ton navigateur par défaut s'il s'agit de Chrome, Edge ou Brave, dans un profil à part, sans ton compte).
   - **Navigateur** : il s'ouvre dans un onglet de ton navigateur habituel.
4. Option, avec Chrome ou Edge : « Installer l'appli » en bas du menu en fait une appli installée, avec son icône dans la barre des tâches et une barre de titre Windows dessinée aux couleurs de l'outil.

Hune tourne ensuite en arrière-plan, sans fenêtre noire : son icône (un « H » sur fond sombre) apparaît près de l'horloge Windows. Clic dessus pour rouvrir le dashboard, clic droit > Quitter pour l'arrêter. Windows peut afficher « Windows a protégé votre ordinateur » la première fois (le fichier n'est pas signé) : clique sur *Informations complémentaires* puis *Exécuter quand même*.

Démo en ligne (données fictives) : https://hoyezkillian.github.io/Hune/

Ce que fait le module HUNE Security :

- connexions, ports ouverts, pare-feu, antivirus, services importants et journal de sécurité (Windows et Linux) ;
- détection des attaques : échecs de connexion par adresse, force brute, connexions suspectes, nouveaux ports, avec un **score de risque** sur 100 ;
- **historique** des événements sur 90 jours (fichier `history.db` sur ta machine) ;
- **alertes sur le téléphone** : dans *Réglages*, carte « Connecte ton téléphone à Hune », clique sur *Connecter mon téléphone* et scanne le QR code (appli gratuite ntfy, sans compte) ;
- **alertes Discord** (facultatif) : colle l'adresse d'un webhook de ton salon dans la carte « Alertes » de la page HUNE Security, puis clique sur *Tester* ;
- **« C'est une arnaque ? »** : colle un SMS, un e-mail ou un lien louche et Hune dit s'il est risqué, pourquoi, et quoi faire. Le message reste sur ta machine ; seuls le nom du site et les liens raccourcis sont vérifiés en ligne (destination réelle, âge du site, liste de sites dangereux), sans jamais ouvrir le site ;
- sous Windows, le bouton **Relancer en admin** débloque le journal de sécurité (Windows te demande de confirmer).

Les autres modules :

- **Vue d'ensemble personnalisable** : le bouton *Personnaliser* permet de déplacer les blocs directement sur la page, d'en ajouter ou d'en masquer (guide « Par où commencer », brief, machines, score de sécurité, espace disque, alertes, à traiter, vérificateur d'arnaque, stream, semaine de jeu, sauvegardes, raccourcis) et de les mettre en demi ou pleine largeur. Le choix reste dans le navigateur.
- **Menu à ta mesure** : les modules sont rangés par familles (*Ton ordinateur*, *Jeux et vidéos*) et ceux qui ne te servent pas se masquent dans *Réglages*. Security, Studio et Gaming sont découpés en onglets.
- **Modes en un clic** (Windows) : *Jeu*, *Travail* et *Soirée* ouvrent les applis et les sites que tu as choisis et ferment les autres, comme si tu cliquais sur la croix. Un travail non enregistré n'est jamais perdu : l'appli te demande d'abord.
- **Réglages** : page *Réglages* en bas du menu pour choisir le thème, la taille des icônes (20, 16 ou 12 px), un texte plus grand, et couper les explications du menu, les animations ou les décors ASCII.
- **Brief du matin** : chaque jour à l'heure choisie, un résumé de tous les modules en tête de l'accueil (sécurité, disques, sauvegardes, lives prévus, dernières parties), rédigé par l'IA si elle est réglée, et envoyé sur Discord si tu veux.
- **HUNE Studio** : ta chaîne Twitch (statistiques, rediffusions, planning, idées). Connecte ton compte Twitch pour changer le titre et la catégorie depuis l'outil.
- **Mode Live** (page HUNE Studio) : avant le live, vérifie OBS, propose de fermer les programmes gourmands et annonce le live sur Discord ; pendant, suit le live toutes les 5 s ; après, écrit un rapport. Dans OBS, active *Outils > Paramètres du serveur WebSocket* et colle le mot de passe dans les réglages du Mode Live.
- **Scènes OBS** (page HUNE Studio) : change de scène en un clic, choisis l'écran à montrer, place ta webcam à la souris et règle le son, sans ouvrir OBS. Clique sur « Brancher OBS » : Hune s'occupe de la liaison.
- **Raccourcis et Stream Deck** (page HUNE Studio) : change de scène, coupe ton micro, lance un enregistrement ou un mode sans quitter ton jeu, avec les touches de ton choix. « Ajouter Hune au Stream Deck » installe un bouton Hune dans le logiciel d'Elgato (version 7.1 ou plus) ; chaque touche montre son état.
- **HUNE Gaming** : bibliothèque Steam, objectifs, notes et tutos écrits par l'IA. Les parties sont détectées toutes seules, avec CPU, RAM, GPU et FPS (les FPS exigent le mode administrateur ; l'outil PresentMon est téléchargé depuis sa page officielle et vérifié par son empreinte).
- **IA** : réglée sur « Automatique » par défaut. Si [Ollama](https://ollama.com) est installé, Hune le trouve et choisit le meilleur modèle ; sinon un bouton télécharge `qwen2.5:7b`. Claude (clé API Anthropic) ou un serveur compatible OpenAI restent possibles.

HUNE Network fait de vraies sauvegardes : un dossier copié en `.zip`, à la main ou toutes les N heures, en gardant les dernières copies.

**Mises à jour** : quand une nouvelle version sort, un bouton « Mettre à jour » apparaît en bas du menu. Hune la télécharge depuis la page Releases, vérifie son empreinte SHA-256, remplace le `.exe` et redémarre tout seul, même lancé en administrateur. Sur le téléphone, le dashboard s'installe comme une appli (menu du navigateur › « Ajouter à l'écran d'accueil »).

## Tu utilisais Dash-safety ?

Hune est le nouveau nom de Dash-safety (décembre 2026). Rien n'est perdu :

- le bouton « Mettre à jour » d'une ancienne version installe Hune comme d'habitude ;
- au premier lancement, le dossier `%AppData%\dash-safety` devient `%AppData%\hune` (jeton, historique, réglages Discord, Twitch et Gaming gardés). Si la fenêtre de l'appli était encore ouverte, le déplacement se fait au lancement suivant ;
- les réglages d'affichage (widgets, taille des icônes…) sont repris tout seuls ;
- les variables `DASH_…` marchent encore, mais les nouveaux noms sont `HUNE_…` ;
- sur un serveur Linux, relancer `install-linux.sh` remplace le service `dash-safety` par `hune` en gardant `/var/lib/dash-safety` (renommé `/var/lib/hune`).

Seul changement à faire à la main : renommer ton raccourci ou ton ancien `Dash-safety.exe` en `Hune.exe` si tu veux. Le lien de l'ancienne démo (`/Dash-safety/`) ne marche plus : la démo est sur [hoyezkillian.github.io/Hune](https://hoyezkillian.github.io/Hune/).

## Sur un serveur Linux

Pour surveiller un serveur ou un homelab en continu (service systemd, accès par tunnel SSH) :
[docs/relier-un-serveur.md](docs/relier-un-serveur.md), avec le script [scripts/install-linux.sh](scripts/install-linux.sh).
Pour l'ouvrir depuis ton téléphone, en HTTPS et avec un mot de passe (Tailscale Serve, ou Caddy dans Docker) :
[docs/acces-a-distance.md](docs/acces-a-distance.md).

## Développer

| Dossier | Contenu |
|---|---|
| [`web/`](web/) | L'interface (React + TypeScript). Voir [web/README.md](web/README.md). |
| [`agent/`](agent/) | L'agent Go : mesure la machine, expose l'API et sert l'interface. Voir [agent/README.md](agent/README.md). |
| `scripts/build.sh` | Construit l'interface, l'embarque dans l'agent et produit les binaires dans `dist/`. |

Publier une nouvelle version : sur GitHub, *Actions > Release > Run workflow* avec le numéro (ex. `v0.2.0`), ou `git tag v0.2.0 && git push origin v0.2.0`. La CI construit et publie les binaires.
