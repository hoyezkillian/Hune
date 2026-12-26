# Hune

**Ton PC, tes jeux et tes lives, enfin au même endroit.** Repère les arnaques, trouve pourquoi ton PC rame, lance ton live en un clic et transforme-le en vidéos : une seule appli pour Windows, gratuite et auto-hébergée.

La **hune**, c'est la plateforme en haut du mât d'un navire, d'où l'on surveille tout l'horizon : un poste d'observation qui donne une vue d'ensemble. Le menu range ses modules en deux familles :

| Ton ordinateur | Rôle |
|---|---|
| **Mon PC** | « Pourquoi mon PC rame ? » et « Nettoyer mon PC » (fichiers temporaires, vieux téléchargements, doublons) |
| **HUNE Security** | « C'est une arnaque ? », connexions, ports, antivirus, pare-feu, score de risque, historique |
| **HUNE Network** | processeur (et sa température, si ton PC la donne), mémoire, disques, réseau, programmes gourmands, sauvegardes |
| **Tout ranger** | Les applis et les onglets qui traînent, rangés en un clic et rouverts quand tu veux |
| **Outils** | Alléger une vidéo pour Discord, convertir, assembler des PDF, capturer l'écran, ranger tes téléchargements |
| **Modes** | Jeu, Travail ou Soirée : tes applis s'ouvrent et se ferment en un clic |

| Jeux et vidéos | Rôle |
|---|---|
| **HUNE Gaming** | à quoi jouer ce soir, bibliothèque Steam, promos, sessions de jeu avec FPS, panneau par-dessus le jeu, tutos par IA |
| **HUNE Studio** | chaîne et chat Twitch, Mode Live, scènes OBS, raccourcis clavier et Stream Deck |
| **HUNE Editor** | montage des lives : découpe, textes, sous-titres, formats verticaux, envoi sur YouTube et TikTok |

**Démo en ligne (données fictives) : [khoyez.me/hune](https://khoyez.me/hune/)**

![Vue d'ensemble personnalisable : score de sécurité, espace disque, alertes et choses à traiter](web/public/captures/overview.jpg)

| HUNE Security | HUNE Network |
|---|---|
| ![Page Sécurité : score de risque, force brute, ports exposés](web/public/captures/security.jpg) | ![Page HUNE Network : processeur, mémoire et réseau en direct](web/public/captures/home.jpg) |

| Mon PC | HUNE Gaming |
|---|---|
| ![Mon PC : deux raisons trouvées pour un PC lent, avec un bouton pour chacune](web/public/captures/care.jpg) | ![HUNE Gaming : sessions de jeu et temps de jeu de la semaine](web/public/captures/gaming.jpg) |

| Mode Live | Scènes OBS |
|---|---|
| ![Mode Live : OBS, programmes gourmands, titre et catégorie du live](web/public/captures/live.jpg) | ![Scènes OBS : choix de la scène, aperçu et éléments à déplacer à la souris](web/public/captures/scenes.jpg) |

| HUNE Editor | Modes |
|---|---|
| ![HUNE Editor : clips proposés après un live, rediffusions et enregistrements](web/public/captures/editor.jpg) | ![Modes : Jeu, Travail et Soirée](web/public/captures/modes.jpg) |

## Utiliser Hune (sans rien installer)

1. Va sur la page [**Releases**](https://github.com/hoyezkillian/hune/releases/latest).
2. Télécharge le fichier de ton système (Windows : `Hune.exe`).
3. Double-clique dessus : une petite fenêtre te demande comment l'ouvrir.
   - **Application** : le dashboard s'ouvre dans sa propre fenêtre, comme un logiciel (avec ton navigateur par défaut s'il s'agit de Chrome, Edge ou Brave, dans un profil à part, sans ton compte).
   - **Navigateur** : il s'ouvre dans un onglet de ton navigateur habituel.
4. Option, avec Chrome ou Edge : « Installer l'appli » dans la barre du haut en fait une appli installée, avec son icône dans la barre des tâches et une barre de titre Windows dessinée aux couleurs de l'outil.

Hune tourne ensuite en arrière-plan, sans fenêtre noire : son icône (une hune blanche sur fond sombre) apparaît près de l'horloge Windows. Clic dessus pour rouvrir le dashboard, clic droit > Quitter pour l'arrêter. Windows peut afficher « Windows a protégé votre ordinateur » la première fois (le fichier n'est pas signé) : clique sur *Informations complémentaires* puis *Exécuter quand même*.

Ce que fait le module HUNE Security :

- connexions, ports ouverts, pare-feu, antivirus, services importants et journal de sécurité (Windows et Linux) ;
- détection des attaques : échecs de connexion par adresse, force brute, connexions suspectes, nouveaux ports, avec un **score de risque** sur 100 ;
- **historique** des événements sur 90 jours (fichier `history.db` sur ta machine) ;
- **alertes sur le téléphone** (coupées par défaut) : problèmes du PC, début de ton live, vidéos envoyées et, si tu le veux, messages du chat. Dans *Réglages*, carte « Connecte ton téléphone à Hune », clique sur *Connecter mon téléphone* et scanne le QR code (appli gratuite ntfy, sans compte) ;
- **alertes Discord** (facultatif) : colle l'adresse d'un webhook de ton salon dans la carte « Alertes » de la page HUNE Security, puis clique sur *Tester* ;
- **« C'est une arnaque ? »** : colle un SMS, un e-mail ou un lien louche et Hune dit s'il est risqué, pourquoi, et quoi faire. Le message reste sur ta machine ; seuls le nom du site et les liens raccourcis sont vérifiés en ligne (destination réelle, âge du site, liste de sites dangereux), sans jamais ouvrir le site ;
- **agir depuis une alerte** : bloquer une adresse, fermer un programme, relancer un service ou réactiver le pare-feu, toujours après une confirmation ;
- sous Windows, le bouton **Relancer en admin** débloque le journal de sécurité (Windows te demande de confirmer).

Les autres modules :

- **Premier lancement guidé** : dis ce que tu fais avec ton PC (jeux, stream, travail ou un peu de tout) et Hune règle son menu et ses couleurs. Une courte visite encadre ensuite les vrais boutons et dit à quoi ils servent. Elle présente l'Assistant et, à chaque étape, la phrase à lui dire pour faire la même chose. À refaire quand tu veux depuis *Réglages* ;
- **Vue d'ensemble personnalisable** : le bouton *Personnaliser* permet de déplacer les blocs directement sur la page, de les agrandir en tirant leur coin, et de régler chacun d'un clic (nom, couleur, ce qu'il montre). On choisit aussi l'espace, le nombre de colonnes et les blocs affichés : guide « Par où commencer », brief, machines, score de sécurité, espace disque, alertes, à traiter, vérificateur d'arnaque, stream, semaine de jeu, sauvegardes, raccourcis, compteur « Tu as économisé », horloge, pense-bête et liens. Le choix reste dans le navigateur.
- **Rappels** : dis à l'Assistant « rappelle-moi de lancer le live à 20 h » (ou « tous les jours à 9 h », « dans 10 minutes »), ou ajoute-les dans *Réglages*, section Notifications. À l'heure, Hune envoie une notification Windows ; pendant un jeu, où Windows les cache, il affiche sa propre petite carte en bas à droite, sans toucher au jeu et invisible pour tes spectateurs. Hune doit tourner, au moins près de l'horloge ;
- **Petites notifications** (coupées par défaut, sauf les rappels que tu demandes) : dans Hune, un problème sur le PC, un travail fini ou une nouvelle version s'affiche dans un coin, puis s'en va. À activer dans *Réglages*, section Notifications, où l'on choisit aussi le coin et les sortes ;
- **Assistant** : la même chose en discussion, avec la hune du logo qui s'anime. Il fait presque tout ce que Hune sait faire, sans IA (« range tout », « prépare mon live », « mets un fond bleu et violet », « cache Gaming du menu », « prévois un live demain à 21 h », « note que je dois… »), répond sur ton PC (« il me reste combien de place ? ») et, pour tout le reste, passe la question à ton IA si elle est réglée. Il demande ton ok avant de fermer ou supprimer, et avant d'envoyer ta première question à une IA en ligne. Il cherche aussi sur Internet dans le navigateur que tu nommes (« cherche des crêpes sur Brave »), écrit le planning de ta soirée et trouve un tuto pour ton jeu. Une visite à part montre tout ce qu'il sait faire, avec une phrase à essayer à chaque étape.
- **Parler à l'Assistant** : un clic sur le micro, ou un raccourci clavier en plein jeu, et Hune écrit ce que tu dis pendant que tu parles, puis le fait dès que tu te tais. « Tester mon micro », dans les Réglages, montre ce qu'il entend. La réponse s'affiche par-dessus la partie, et tu confirmes en disant « oui » ou « non ». Ta voix reste sur ton PC (un seul téléchargement, d'environ 690 Mo ; reconnaissance par Parakeet de NVIDIA, licence CC BY 4.0, et sherpa-onnx). Coupé tant que tu ne l'actives pas
- **Ton live en une phrase** : « prépare mon live avec mes scènes favorites et le titre live warthunder ». Hune montre tout sur une carte, tu corriges, tu dis oui. Il devine aussi la catégorie d'après le titre : « live warthunder » choisit War Thunder, que tu peux changer. Il enchaîne aussi plusieurs demandes : « ferme Discord, coupe mon micro et prépare mon live ». Une étoile dans HUNE Studio garde tes scènes favorites.
- **Demander à Hune (Ctrl+K)** : tape ce que tu veux avec tes mots. « Prépare mon live », « mon PC rame », « ferme Chrome et ouvre Spotify », « coupe mon micro » : Hune le fait. Il montre d'abord ce qu'il va faire et attend ton ok avant de fermer, supprimer, redémarrer ou passer en direct. Sinon, il ouvre la bonne page, au bon endroit. Tout est compris sur ton PC, sans IA ; si une phrase lui échappe et que ton IA est réglée, tu peux choisir « Demander à l'IA ».
- **Mon PC** : « Pourquoi mon PC rame ? » donne les raisons en mots simples, avec un bouton pour chacune. « Nettoyer mon PC » trouve la place à gagner ; rien n'est supprimé sans ton accord, et les téléchargements et doublons vont dans la corbeille.
- **Ton PC et ton serveur ensemble** (coupé par défaut) : si tu as un serveur Linux chez toi, relie-le dans *Réglages › Comptes et services › Ton serveur*. HUNE Network montre alors les deux côte à côte (processeur, mémoire, disques, ce qui demande ton attention), et la vue d'ensemble aussi. Rien à installer sur le serveur ni de port à ouvrir : Hune le lit par SSH, ton mot de passe sert une fois et n'est pas gardé, et la clé qu'il ajoute ne peut que lire. Un bouton l'affiche ou le masque.
- **Tu as économisé** : le nombre d'applis et d'onglets que Hune t'a évité d'ouvrir ces 7 derniers jours, sur l'accueil et dans *Mon PC*. Seules les actions réussies comptent, une fois par jour et par appli, et le compte reste sur ton PC.
- **Menu à ta mesure** : les modules sont rangés par familles (*Ton ordinateur*, *Jeux et vidéos*) et « Personnaliser le menu », en bas, te laisse tout changer : glisser les lignes, les renommer, choisir leur icône, masquer ce qui ne sert pas, créer tes groupes, régler l'espace et la largeur. La flèche à gauche du logo réduit le menu à une bande d'icônes. Security, Studio et Gaming sont découpés en onglets.
- **Tout ranger** (Windows) : Hune repère les applis dont tu ne te sers plus, les ferme comme si tu cliquais sur la croix, et met tes onglets de côté. *Tout rouvrir* les ramène, même après un redémarrage. Pour les onglets, une petite extension est à ajouter une fois (Chrome, Edge, Brave, Vivaldi, Opera) ; ils restent sur ton PC
- **Outils** : dépose un fichier et Hune propose ce qui va avec. Une vidéo trop lourde tient dans la limite de Discord (20, 50 ou 500 Mo), se convertit en MP4, MP3 ou GIF ; tes photos (HEIC d'iPhone compris) deviennent des JPG, PNG ou WebP ; les PDF s'assemblent ou se découpent. Tout se fait sur ton PC, le résultat va dans *Téléchargements\Hune* et l'original ne bouge pas. Sous Windows, il y a aussi la capture d'écran, même en jeu avec une touche de ton choix. Une croix retire de la liste ce qui est fini, sans supprimer le fichier. *Ranger tes téléchargements* trie le dossier par type et peut tout remettre comme avant.
- **Récupérer ta vidéo avec son lien** (page Outils) : colle le lien de ta vidéo YouTube ou TikTok et elle revient en MP4. C'est réservé à tes vidéos et à celles que tu as le droit de récupérer. Hune ne se connecte à aucun compte et ne contourne aucune protection.
- **Modes en un clic** (Windows) : *Jeu*, *Travail* et *Soirée* ouvrent les applis et les sites que tu as choisis et ferment les autres, comme si tu cliquais sur la croix. Un travail non enregistré n'est jamais perdu : l'appli te demande d'abord.
- **Réglages** : page *Réglages* (l'écrou de la barre du haut), rangée en neuf sections : général, apparence, menu, notifications, intelligence artificielle, comptes, raccourcis, sauvegarde et aide. Tu y branches ton IA, Twitch, OBS ou Steam sans chercher dans quel module. Elle sert aussi à choisir les couleurs (noir et blanc, neuf thèmes en dégradé ou tes deux couleurs, en sombre ou en clair), l'espace et la taille des icônes du menu, un texte plus petit ou plus grand, et couper les explications du menu, les animations ou les décors ASCII. C'est aussi là que tu relies ton téléphone et que tu peux lancer Hune avec Windows (coupé par défaut).
- **En français ou en anglais** : la langue se choisit dans la fenêtre de lancement, sur la page d'accueil du site ou dans *Réglages*. Les alertes, le brief, les demandes dans Ctrl+K et le vérificateur d'arnaque suivent. Au premier lancement, Hune prend la langue de Windows.
- **Mes réglages me suivent** : dans *Réglages*, *Sauvegarder mes réglages* crée un fichier à garder. Sur un autre PC ou après une réinstallation, *J'ai déjà une sauvegarde* remet couleurs, menu, modes, raccourcis, notes et idées. Tes comptes (Twitch, YouTube, Discord, IA…) n'y sont que si tu choisis un mot de passe, qui les chiffre.
- **Un souci ?** : dans *Réglages*, section *Aide*, signale un bug ou propose une idée. Hune montre tout ce qui part avant l'envoi, et ne joint des infos techniques (version, navigateur, taille de la fenêtre) que si tu coches la case.
- **Brief du matin** : chaque jour à l'heure choisie, un résumé de tous les modules en tête de l'accueil (sécurité, disques, sauvegardes, lives prévus, dernières parties), rédigé par l'IA si elle est réglée, et envoyé sur Discord si tu veux.
- **HUNE Studio** : ta chaîne Twitch (statistiques, rediffusions, planning, idées). Connecte ton compte Twitch pour changer le titre et la catégorie depuis l'outil.
- **Mode Live** (page HUNE Studio) : avant le live, vérifie OBS, propose de fermer les programmes gourmands et annonce le live sur Discord ; pendant, suit le live toutes les 5 s ; après, écrit un rapport. Dans OBS, active *Outils > Paramètres du serveur WebSocket* et colle le mot de passe dans les réglages du Mode Live.
- **Scènes OBS** (page HUNE Studio) : change de scène en un clic, choisis l'écran à montrer, place ta webcam à la souris et règle le son, sans ouvrir OBS. Clique sur « Lancer OBS » : il démarre caché près de l'horloge, et Hune s'y branche tout seul. « Afficher OBS » le montre quand tu en as besoin. « Garder en petit » laisse le retour du live dans un coin, sur toutes les pages.
- **Chat Twitch** (page HUNE Studio) : lis ton chat en direct, aussi sous le retour en petit. Hune le lit sans compte et ne peut pas y écrire.
- **Raccourcis et Stream Deck** (page HUNE Studio) : change de scène, coupe ton micro, lance un enregistrement ou un mode sans quitter ton jeu, avec les touches de ton choix. « Ajouter Hune au Stream Deck » installe un bouton Hune dans le logiciel d'Elgato (version 7.1 ou plus) ; chaque touche montre son état.
- **Scènes OBS** (page HUNE Studio) : glisse chaque élément, agrandis-le par un coin, ou tire un côté pour changer seulement sa largeur ou sa hauteur (l'image est coupée ou étirée, au choix). Ajoute ton chat Twitch pour que tes viewers le voient, à placer séparément de ta caméra : fond, opacité, taille du texte, messages qui s'effacent, et messages dans des bulles à tes couleurs. Donne un contour, des coins arrondis ou une forme ronde à ta webcam, et des bords en fondu ou de la transparence à une image. Mets la photo de ton choix derrière toi, avec un fond vert ou un ajout gratuit d'OBS qui te détoure (Hune dit lequel). « Défi » est un panneau à composer toi-même : titre, jeux, boss, morts, victoires, défaites, tentatives, chrono ou tes propres compteurs, à placer librement, même sur ton image à toi. Tu comptes au clic, au clavier, depuis un Stream Deck ou en le disant à Hune.
- **Hune par-dessus ton jeu** (page HUNE Gaming, onglet *En jeu*, Windows, coupé par défaut) : une touche ouvre un petit panneau devant ta partie, la même te ramène au jeu. Tu y règles le son de chaque appli, tes scènes OBS, et tu lis ton chat, tes FPS et la charge du PC. Refermé, il peut rester à l'écran en discret, sans gêner tes clics, et tes spectateurs ne le voient pas. Tu choisis son fond, son opacité, sa taille (en tirant ses bords et ses coins), ce qu'il montre, et la place du chat et du retour de ta caméra. En jeu, choisis l'affichage « fenêtré sans bordure ».
- **HUNE Editor** : ouvre une rediffusion Twitch sans la télécharger, ou un enregistrement OBS, et garde les bons moments. Textes à glisser sur l'image, sous-titres écrits sur ton PC (Whisper), transitions, musique, voix isolée, formats 16:9, 9:16, 1:1 et 4:5. Export en .mp4, ou envoi sur YouTube et dans les brouillons TikTok (il faut créer ton appli chez chacun, le guide est dans la page).
- **Clips proposés** (page HUNE Editor) : après un live, Hune propose les moments où le chat s'est emballé, déjà découpés en vertical. Il doit être ouvert pendant le live ; il compte les messages mais ne garde ni leur texte ni les pseudos.
- **HUNE Gaming** : « À quoi je joue ce soir ? » selon ton temps libre, promos de ta liste de souhaits, bibliothèque Steam, objectifs, notes et tutos écrits par l'IA. Les parties sont détectées toutes seules, avec CPU, RAM, GPU et FPS (les FPS exigent le mode administrateur ; l'outil PresentMon est téléchargé depuis sa page officielle et vérifié par son empreinte).
- **IA** : réglée sur « Automatique » par défaut. Si [Ollama](https://ollama.com) est installé, Hune le trouve et choisit le meilleur modèle ; sinon un bouton télécharge `qwen2.5:7b`. Sans Ollama, « En ligne » branche OpenRouter (gratuit) avec ta propre clé ; Hune l'essaie tout de suite et dit ce qui bloque. Claude (clé API Anthropic) ou un serveur compatible OpenAI restent possibles. L'écran dit toujours ce qui est envoyé et à qui ; les clés restent sur le PC.

HUNE Network fait de vraies sauvegardes : un dossier copié en `.zip`, à la main ou toutes les N heures, en gardant les dernières copies.

**Mises à jour** : quand une nouvelle version sort, un bouton « Mettre à jour » apparaît dans la barre du haut. Clique sur le numéro de version, juste à côté, pour lire ce qu'elle apporte et revoir les nouveautés des versions précédentes. Hune la télécharge depuis la page Releases, vérifie son empreinte SHA-256, remplace le `.exe` et redémarre tout seul, même lancé en administrateur. Sur le téléphone, le dashboard s'installe comme une appli (menu du navigateur › « Ajouter à l'écran d'accueil »).

## Tu utilisais Dash-safety ?

Hune est le nouveau nom de Dash-safety (décembre 2026). Rien n'est perdu :

- depuis une version v0.9.3 ou plus ancienne, télécharge [Hune.exe](https://github.com/hoyezkillian/hune/releases/latest) et lance-le à la place de l'ancien. Les versions suivantes se mettent à jour avec le bouton « Mettre à jour » ;
- au premier lancement, le dossier `%AppData%\dash-safety` devient `%AppData%\hune` (jeton, historique, réglages Discord, Twitch et Gaming gardés). Si la fenêtre de l'appli était encore ouverte, le déplacement se fait au lancement suivant ;
- les réglages d'affichage (widgets, taille des icônes…) sont repris tout seuls ;
- les variables `DASH_…` marchent encore, mais les nouveaux noms sont `HUNE_…` ;
- sur un serveur Linux, relancer `install-linux.sh` remplace le service `dash-safety` par `hune` en gardant `/var/lib/dash-safety` (renommé `/var/lib/hune`).

Seul changement à faire à la main : renommer ton raccourci ou ton ancien `Dash-safety.exe` en `Hune.exe` si tu veux. Le lien de l'ancienne démo (`/Dash-safety/`) ne marche plus : la démo est sur [khoyez.me/hune](https://khoyez.me/hune/).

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

Publier une nouvelle version : ajouter ses nouveautés en haut de `web/src/modules/news/news.json`, puis sur GitHub, *Actions > Release > Run workflow* avec le numéro (ex. `v0.2.0`), ou `git tag v0.2.0 && git push origin v0.2.0`. La CI construit et publie les binaires.
