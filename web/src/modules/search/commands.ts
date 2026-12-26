// Tout ce que la recherche (Ctrl+K) sait trouver. Ce que Hune fait lui-même quand on le
// demande (« ferme Chrome ») est dans asks.ts.
// Pour une nouvelle page, carte ou action : ajouter une ligne ici, avec un titre qui dit
// ce qu'on veut FAIRE, et dans `words` les mots que quelqu'un taperait sans connaître le
// vocabulaire de l'outil (« rame », « lent »…). Accents, pluriels et fautes sont gérés par match.ts.
import type { Route } from '../../App'
import type { Prefs } from '../../core/prefs'

export type IconName = 'grid' | 'shield' | 'server' | 'broom' | 'twitch' | 'gamepad' | 'scissors' | 'gear' | 'sliders' | 'theme' | 'archive' | 'bolt' | 'wrench' | 'help' | 'lookout' | 'bell'
export type ActionName = 'theme' | 'text' | 'text-small' | 'menu' | 'motion' | 'ascii' | 'hints' | 'edit-menu' | 'tour' | 'assistant-tour' | 'news'

export interface Command {
  id: string
  title: string
  /** Où ça mène, en quelques mots */
  sub: string
  words: string
  icon: IconName
  /** Page à ouvrir… */
  route?: Exclude<Route, 'landing'>
  /** …et endroits à montrer dessus, du plus précis au plus général (voir core/goto.ts) */
  anchors?: string[]
  /** Ou bien une action faite sur place */
  action?: ActionName
}

export const pages: Command[] = [
  { id: 'overview', title: 'Vue d’ensemble', sub: 'Ton résumé du jour', words: 'accueil overview tableau bord resume dashboard debut widgets', icon: 'grid', route: 'overview' },
  { id: 'assistant', title: 'Assistant', sub: 'Demande, il s’en occupe', words: 'ia intelligence artificielle parler discuter question poser demander aide aider robot chat chatgpt', icon: 'lookout', route: 'assistant' },
  { id: 'modes', title: 'Modes', sub: 'Jeu, travail, soirée', words: 'mode ouvrir fermer applis applications logiciels programmes preparer pc clic automatique', icon: 'bolt', route: 'modes' },
  { id: 'tools', title: 'Outils', sub: 'Compresser, convertir', words: 'outil fichier fichiers petits utilitaires', icon: 'wrench', route: 'tools' },
  { id: 'security', title: 'HUNE Security', sub: 'Protection, arnaques', words: 'securite protection danger connexions alertes antivirus', icon: 'shield', route: 'security' },
  { id: 'home', title: 'HUNE Network', sub: 'Mesures, sauvegardes', words: 'reseau pc ordinateur machine serveur home etat sante disques vitesse', icon: 'server', route: 'home' },
  { id: 'tidy', title: 'Tout ranger', sub: 'Applis et onglets', words: 'fermer ranger applis applications logiciels onglets fenetres bureau bazar bordel desordre trop ouvert', icon: 'archive', route: 'tidy' },
  { id: 'care', title: 'Mon PC', sub: 'Nettoyer, accélérer', words: 'ordinateur entretien vitesse place nettoyage', icon: 'broom', route: 'care' },
  { id: 'stream', title: 'HUNE Studio', sub: 'Tes lives Twitch', words: 'stream streamer twitch chaine planning statistiques stats vues viewers spectateurs abonnes followers', icon: 'twitch', route: 'stream' },
  { id: 'gaming', title: 'HUNE Gaming', sub: 'Tes jeux, tes tutos', words: 'jeux jeu jouer steam', icon: 'gamepad', route: 'gaming' },
  { id: 'editor', title: 'HUNE Editor', sub: 'Monter tes vidéos', words: 'montage monter video videos editeur couper decouper clip vod', icon: 'scissors', route: 'editor' },
  { id: 'settings', title: 'Réglages', sub: 'Tout régler au même endroit', words: 'parametres options preferences configuration configurer', icon: 'gear', route: 'settings' },
  { id: 'setup', title: 'Premier lancement', sub: 'Brancher tes services pas à pas', words: 'installer configurer configuration brancher connecter commencer assistant aide discord twitch steam ia', icon: 'sliders', route: 'setup' },
]

const places: Command[] = [
  // Vue d'ensemble
  { id: 'customize', title: 'Choisir ce que j’affiche à l’accueil', sub: 'Vue d’ensemble', words: 'personnaliser widgets cartes blocs deplacer glisser ranger ordre masquer ajouter agrandir reduire taille couleur renommer colonnes espace horloge heure', icon: 'grid', route: 'overview', anchors: ['customize'] },
  { id: 'note', title: 'Noter quelque chose', sub: 'Vue d’ensemble', words: 'note pense bete memo liste courses', icon: 'grid', route: 'overview', anchors: ['note', 'customize'] },
  { id: 'reminders', title: 'Voir ou ajouter un rappel', sub: 'Réglages', words: 'rappel rappels rappeler prevenir heure alarme minuteur reveil notification windows jeu oublier', icon: 'bell', route: 'settings', anchors: ['reminders'] },
  { id: 'popups', title: 'Régler les petites notifications de Hune', sub: 'Réglages', words: 'pop up popup popups notification notifications coin activer desactiver couper bulle message', icon: 'bell', route: 'settings', anchors: ['popups'] },
  { id: 'links', title: 'Ouvrir mes sites préférés', sub: 'Vue d’ensemble', words: 'liens favoris sites raccourcis internet adresse ajouter', icon: 'grid', route: 'overview', anchors: ['links', 'customize'] },
  { id: 'brief', title: 'Lire mon brief du matin', sub: 'Vue d’ensemble', words: 'resume journee jour actualiser nouvelles', icon: 'grid', route: 'overview', anchors: ['brief'] },
  { id: 'brief-setup', title: 'Changer l’heure du brief du matin', sub: 'Vue d’ensemble', words: 'regler reglages horaire discord', icon: 'grid', route: 'overview', anchors: ['brief-setup', 'brief'] },
  { id: 'colors', title: 'Changer les couleurs de Hune', sub: 'Réglages', words: 'theme themes fond arriere plan degrade palette couleur bleu violet rose rouge orange vert ocean aurore personnaliser apparence', icon: 'theme', route: 'settings', anchors: ['colors'] },
  { id: 'language', title: 'Mettre Hune en anglais ou en français', sub: 'Réglages', words: 'langue langues changer anglais francais english french language traduire traduction', icon: 'gear', route: 'settings', anchors: ['general'] },
  { id: 'autostart', title: 'Lancer Hune au démarrage de Windows', sub: 'Réglages', words: 'demarrer demarrage automatique automatiquement tout seul allumer allumage ordinateur pc session ouvrir', icon: 'gear', route: 'settings', anchors: ['general'] },
  { id: 'admin', title: 'Relancer Hune en administrateur', sub: 'Réglages', words: 'admin administrateur mode droits relancer redemarrer windows autorisation fps', icon: 'gear', route: 'settings', anchors: ['general'] },
  { id: 'voice', title: 'Parler à l’Assistant au micro', sub: 'Réglages', words: 'micro microphone voix vocal vocale dicter dictee parler ecouter oral commande raccourci jeu', icon: 'lookout', route: 'settings', anchors: ['voice'] },
  { id: 'voice-test', title: 'Tester mon micro', sub: 'Réglages', words: 'micro microphone test essai essayer entend entendre voix marche casque volume', icon: 'lookout', route: 'settings', anchors: ['voice-test', 'voice'] },
  { id: 'ai-setup', title: 'Brancher une IA à Hune', sub: 'Réglages', words: 'connecter relier choisir changer regler cle api ollama claude abonnement openrouter mistral groq chatgpt gratuit gratuite intelligence artificielle assistant modele', icon: 'lookout', route: 'settings', anchors: ['ai'] },
  { id: 'accounts', title: 'Voir et relier mes comptes', sub: 'Réglages', words: 'compte comptes services connecter brancher deconnecter lier twitch obs steam youtube tiktok connexions', icon: 'gear', route: 'settings', anchors: ['accounts'] },
  { id: 'server', title: 'Voir mon serveur à côté de mon PC', sub: 'Réglages', words: 'serveur maison homelab linux debian raspberry nas ssh relier connecter ajouter machine distance acer afficher masquer deux ensemble', icon: 'server', route: 'settings', anchors: ['server', 'accounts'] },
  { id: 'editor-folders', title: 'Choisir les dossiers de mes vidéos', sub: 'Réglages', words: 'dossier emplacement enregistrements obs musiques exports montages changer ranger disque', icon: 'gear', route: 'settings', anchors: ['editor-folders'] },
  { id: 'transfer', title: 'Sauvegarder ou retrouver mes réglages', sub: 'Réglages', words: 'sauvegarde enregistrer exporter importer export import recuperer restaurer transferer copier nouveau pc ordinateur portable changer appareil reinstaller desinstaller configuration profil synchroniser compte', icon: 'archive', route: 'settings', anchors: ['transfer'] },
  { id: 'report', title: 'Signaler un souci ou proposer une idée', sub: 'Réglages', words: 'bug probleme erreur plante marche pas casse contacter contact createur developpeur support avis suggestion message formulaire retour feedback', icon: 'help', route: 'settings', anchors: ['report-form', 'report'] },
  // Modes
  { id: 'mode-game', title: 'Passer mon PC en mode Jeu', sub: 'Modes', words: 'jouer gaming lancer ouvrir fermer applis', icon: 'bolt', route: 'modes', anchors: ['mode-game'] },
  { id: 'mode-work', title: 'Passer mon PC en mode Travail', sub: 'Modes', words: 'travailler bosser cours devoirs concentration lancer ouvrir fermer applis', icon: 'bolt', route: 'modes', anchors: ['mode-work'] },
  { id: 'mode-evening', title: 'Passer mon PC en mode Soirée', sub: 'Modes', words: 'soir film serie musique detente lancer ouvrir fermer applis', icon: 'bolt', route: 'modes', anchors: ['mode-evening'] },
  // Outils
  { id: 'compress', title: 'Compresser une vidéo pour Discord', sub: 'Outils', words: 'compression reduire alleger taille poids trop lourd lourde limite nitro envoyer fichier image mo', icon: 'wrench', route: 'tools', anchors: ['drop'] },
  { id: 'convert-video', title: 'Convertir une vidéo en MP4, MP3 ou GIF', sub: 'Outils', words: 'conversion convertisseur format mkv mov avi webm son audio extraire musique transformer', icon: 'wrench', route: 'tools', anchors: ['drop'] },
  { id: 'convert-image', title: 'Convertir une image ou une photo d’iPhone', sub: 'Outils', words: 'conversion convertisseur format heic jpg jpeg png webp avif photos transformer', icon: 'wrench', route: 'tools', anchors: ['drop'] },
  { id: 'pdf', title: 'Assembler ou découper un PDF', sub: 'Outils', words: 'pdf fusionner fusion joindre reunir pages extraire garder separer image photo document scan', icon: 'wrench', route: 'tools', anchors: ['drop'] },
  { id: 'video-link', title: 'Récupérer ma vidéo avec son lien', sub: 'Outils', words: 'telecharger youtube tiktok lien url adresse mp4 enregistrer video', icon: 'wrench', route: 'tools', anchors: ['video-link'] },
  { id: 'capture', title: 'Faire une capture d’écran', sub: 'Outils', words: 'screenshot screen photo ecran imprimer copier image zone', icon: 'wrench', route: 'tools', anchors: ['capture'] },
  { id: 'sort-downloads', title: 'Ranger mes téléchargements', sub: 'Outils', words: 'trier tri dossier telechargement bazar desordre organiser classer fichiers vrac', icon: 'wrench', route: 'tools', anchors: ['sort-downloads'] },
  // Tout ranger
  { id: 'tidy-now', title: 'Fermer tout ce qui traîne', sub: 'Tout ranger', words: 'ranger applis applications logiciels programmes onglets fenetres fermer vider bureau bazar bordel desordre trop ouvert d un coup', icon: 'archive', route: 'tidy', anchors: ['tidy-now'] },
  { id: 'tidy-back', title: 'Retrouver mes onglets et mes applis rangés', sub: 'Tout ranger', words: 'rouvrir remettre restaurer recuperer reouvrir onglet mis cote perdu perdus', icon: 'archive', route: 'tidy', anchors: ['tidy-back'] },
  { id: 'tidy-tabs', title: 'Ranger les onglets de mon navigateur', sub: 'Tout ranger', words: 'extension chrome edge brave installer ajouter onglet internet mettre cote', icon: 'archive', route: 'tidy', anchors: ['tidy-tabs', 'tidy-now'] },
  // Security
  { id: 'scam', title: 'Vérifier si un message est une arnaque', sub: 'Security', words: 'lien louche sms mail email phishing hameconnage escroquerie faux colis verifier spam', icon: 'shield', route: 'security', anchors: ['scam'] },
  { id: 'detection', title: 'Voir si quelqu’un essaie d’entrer sur mon PC', sub: 'Security', words: 'pirate pirater hack hacker intrus intrusion attaque suspect detection risque score danger connexion mot passe', icon: 'shield', route: 'security', anchors: ['detection'] },
  { id: 'blocked', title: 'Bloquer ou débloquer une adresse', sub: 'Security', words: 'ip bloquee bannir interdire autoriser liste noire empecher appareil', icon: 'shield', route: 'security', anchors: ['blocked', 'detection'] },
  { id: 'protection', title: 'Vérifier mon antivirus et mon pare-feu', sub: 'Security', words: 'virus defender protection firewall protege malware', icon: 'shield', route: 'security', anchors: ['protection'] },
  { id: 'journal', title: 'Voir les dernières connexions à mon PC', sub: 'Security', words: 'journal evenements session ouverture echec windows admin administrateur logs', icon: 'shield', route: 'security', anchors: ['journal'] },
  { id: 'history', title: 'Voir l’historique des alertes', sub: 'Security', words: 'historique evenements passe semaine mois anciennes', icon: 'shield', route: 'security', anchors: ['history'] },
  { id: 'connections', title: 'Voir quels programmes utilisent Internet', sub: 'Security', words: 'connexions actives reseau applications logiciels ip', icon: 'shield', route: 'security', anchors: ['connections'] },
  { id: 'ports', title: 'Voir les portes ouvertes sur mon PC (ports)', sub: 'Security', words: 'port ecoute expose ouvert reseau', icon: 'shield', route: 'security', anchors: ['ports'] },
  { id: 'phone-alerts', title: 'Recevoir les alertes sur mon téléphone', sub: 'Réglages', words: 'notification notifications prevenir avertir message portable mobile iphone android ntfy qr code relier affiche pas recois marche tester', icon: 'gear', route: 'settings', anchors: ['phone'] },
  { id: 'phone-twitch', title: 'Recevoir mon chat et mes lives Twitch sur mon téléphone', sub: 'Réglages', words: 'notification notifications tchat message viewer spectateur stream direct clip video envoyee youtube tiktok portable mobile', icon: 'gear', route: 'settings', anchors: ['phone'] },
  { id: 'discord-alerts', title: 'Recevoir les alertes sur Discord', sub: 'Security', words: 'notification prevenir message webhook avertir salon', icon: 'shield', route: 'security', anchors: ['alerts'] },
  // Mon PC
  { id: 'slow', title: 'Trouver pourquoi mon PC rame', sub: 'Mon PC', words: 'ramer lent lente lenteur ralentit ralenti lag bug bloque accelerer rapide redemarrer fermer programme', icon: 'broom', route: 'care', anchors: ['slow'] },
  { id: 'savings', title: 'Voir ce que Hune m’a fait économiser', sub: 'Mon PC', words: 'economie economiser evite eviter applis applications logiciels onglets compteur bilan semaine gagner gain', icon: 'broom', route: 'care', anchors: ['savings'] },
  { id: 'bin', title: 'Récupérer un fichier supprimé', sub: 'Mon PC', words: 'corbeille ouvrir voir recuperer restaurer retrouver efface erreur annuler', icon: 'broom', route: 'care', anchors: ['bin', 'clean'] },
  { id: 'clean', title: 'Nettoyer mon PC, faire de la place', sub: 'Mon PC', words: 'nettoyage supprimer effacer vider corbeille fichiers temporaires doublons double telechargements disque plein liberer espace menage', icon: 'broom', route: 'care', anchors: ['clean'] },
  // Network
  { id: 'processes', title: 'Voir les programmes les plus gourmands', sub: 'Network', words: 'programmes gourmands processus applications processeur cpu memoire ram gestionnaire taches', icon: 'server', route: 'home', anchors: ['processes'] },
  { id: 'disks', title: 'Voir la place qui reste sur mes disques', sub: 'Network', words: 'espace disque stockage plein libre ssd go giga capacite', icon: 'server', route: 'home', anchors: ['disks'] },
  { id: 'memory', title: 'Voir la mémoire utilisée', sub: 'Network', words: 'memoire ram utilisation', icon: 'server', route: 'home', anchors: ['memory'] },
  { id: 'bandwidth', title: 'Voir le débit de ma connexion', sub: 'Network', words: 'internet reseau vitesse wifi telechargement envoi bande passante', icon: 'server', route: 'home', anchors: ['bandwidth'] },
  { id: 'hardware', title: 'Connaître les composants de mon PC', sub: 'Network', words: 'materiel carte graphique mere processeur gpu cpu ram configuration fiche modele bios', icon: 'server', route: 'home', anchors: ['hardware'] },
  { id: 'backups', title: 'Voir mes sauvegardes', sub: 'Network', words: 'sauvegarder sauvegarde copie archive zip backup', icon: 'archive', route: 'home', anchors: ['backups'] },
  { id: 'backup-form', title: 'Sauvegarder un dossier', sub: 'Network', words: 'ajouter nouvelle sauvegarde copie copier photos documents fichiers proteger backup', icon: 'archive', route: 'home', anchors: ['backup-form', 'backups'] },
  // Studio
  { id: 'live', title: 'Lancer un live', sub: 'Studio, Mode Live', words: 'demarrer commencer stream streamer obs direct twitch arreter', icon: 'twitch', route: 'stream', anchors: ['live', 'twitch-needed'] },
  { id: 'live-title', title: 'Changer le titre ou le jeu de mon live', sub: 'Studio, Mode Live', words: 'categorie modifier stream twitch', icon: 'twitch', route: 'stream', anchors: ['live', 'twitch-needed'] },
  { id: 'live-setup', title: 'Connecter OBS', sub: 'Studio, Scènes OBS', words: 'brancher regler reglages websocket lier', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'live-announce', title: 'Annoncer mes lives sur Discord', sub: 'Studio, Mode Live', words: 'annonce alerte webhook prevenir message rapport reglages', icon: 'twitch', route: 'stream', anchors: ['live-setup', 'live', 'twitch-needed'] },
  { id: 'obs-scenes', title: 'Changer de scène OBS', sub: 'Studio, Scènes OBS', words: 'scenes scene afficher montrer pause discussion webcam camera placer source texte image overlay', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-chat', title: 'Montrer mon chat Twitch aux viewers', sub: 'Studio, Scènes OBS', words: 'chat tchat afficher incruster spectateurs viewers overlay messages scene obs live', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-size', title: 'Changer la taille d’un élément de ma scène', sub: 'Studio, Scènes OBS', words: 'taille largeur hauteur couper rogner etirer recadrer agrandir webcam camera image cote obs scene', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-style', title: 'Décorer ma webcam ou mon chat', sub: 'Studio, Scènes OBS', words: 'contour bordure cadre bulle bulles rond ronde arrondi coins fondu degrade transparence opacite style couleur webcam camera image chat tchat obs scene', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-challenge', title: 'Montrer mon défi aux viewers', sub: 'Studio, Scènes OBS', words: 'defi challenge composer personnaliser creer importer mon panneau image modele victoires defaites score objectif barre speedrun run no death sans mourir boss battus morts compteur tentative chrono timer souls panneau integration overlay obs scene', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-favorites', title: 'Choisir mes scènes favorites', sub: 'Studio, Scènes OBS', words: 'favoris favorite etoile preferees garder scene avance preparer live obs', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-video', title: 'Voir mon live en vidéo plus fluide et plus nette', sub: 'Studio, Scènes OBS', words: 'apercu retour ecran lent saccade lag qualite floue net camera virtuelle obs', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-mini', title: 'Garder mon live visible en petit', sub: 'Studio, Scènes OBS', words: 'mini fenetre lecteur coin angle flottant retour apercu youtube naviguer pip obs stream', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'chat', title: 'Lire mon chat Twitch', sub: 'Studio, En live', words: 'chat tchat messages message viewers spectateurs parler petit coin flottant twitch live', icon: 'twitch', route: 'stream', anchors: ['chat', 'twitch-needed'] },
  { id: 'obs-launch', title: 'Lancer OBS', sub: 'Studio, Scènes OBS', words: 'ouvrir demarrer obs logiciel cache arriere plan', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-window', title: 'Cacher ou afficher OBS', sub: 'Studio, Scènes OBS', words: 'fenetre obs cacher masquer montrer reduire fermer quitter horloge arriere plan', icon: 'twitch', route: 'stream', anchors: ['obs-window', 'obs-scenes'] },
  { id: 'obs-audio', title: 'Choisir mon micro ou mon casque pour le live', sub: 'Studio, Scènes OBS', words: 'sortie audio son enceintes peripherique casque micro obs', icon: 'twitch', route: 'stream', anchors: ['obs-sound', 'obs-scenes'] },
  { id: 'obs-screen', title: 'Choisir l’écran à montrer en live', sub: 'Studio, Scènes OBS', words: 'ecran ecrans moniteur partager capture fenetre obs scene', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'obs-mute', title: 'Couper mon micro en live', sub: 'Studio, Scènes OBS', words: 'son volume muet mute audio micro obs', icon: 'twitch', route: 'stream', anchors: ['obs-sound', 'obs-scenes'] },
  { id: 'shortcuts', title: 'Choisir mes raccourcis clavier', sub: 'Studio, Raccourcis', words: 'raccourci touche touches clavier hotkey hotkeys personnaliser custom scene micro jeu', icon: 'twitch', route: 'stream', anchors: ['shortcuts'] },
  { id: 'stream-deck', title: 'Brancher un Stream Deck', sub: 'Studio, Raccourcis', words: 'streamdeck elgato boutons touches plugin boitier macro pad connecter', icon: 'twitch', route: 'stream', anchors: ['stream-deck'] },
  { id: 'plan-form', title: 'Prévoir un live', sub: 'Studio', words: 'planning planifier programmer calendrier agenda date horaire ajouter stream', icon: 'twitch', route: 'stream', anchors: ['plan-form', 'planning'] },
  { id: 'ideas', title: 'Noter une idée de stream', sub: 'Studio', words: 'idees noter ajouter live', icon: 'twitch', route: 'stream', anchors: ['ideas'] },
  { id: 'vods', title: 'Revoir mes anciens lives', sub: 'Studio', words: 'rediffusions vod replay videos clips passes', icon: 'twitch', route: 'stream', anchors: ['vods'] },
  { id: 'twitch-setup', title: 'Connecter ma chaîne Twitch', sub: 'Studio', words: 'brancher compte regler reglages lier', icon: 'twitch', route: 'stream', anchors: ['twitch-setup'] },
  // Gaming
  { id: 'panel', title: 'Afficher Hune par-dessus mon jeu', sub: 'Gaming, En jeu', words: 'overlay superposition panneau dessus devant fenetre jeu alt tab raccourci fps performances', icon: 'gamepad', route: 'gaming', anchors: ['panel'] },
  { id: 'obs-behind', title: 'Mettre une photo derrière moi à la webcam', sub: 'Studio, Scènes OBS', words: 'fond arriere plan derriere photo image background vert ecran detourer flou webcam camera remplacer changer cacher chambre obs scene', icon: 'twitch', route: 'stream', anchors: ['obs-scenes'] },
  { id: 'panel-look', title: 'Personnaliser la vignette par-dessus mon jeu', sub: 'Gaming, En jeu', words: 'overlay panneau fond noir blanc theme couleur opacite transparent transparence taille agrandir camera webcam retour chat stats processeur memoire masquer', icon: 'gamepad', route: 'gaming', anchors: ['panel'] },
  { id: 'mixer', title: 'Régler le son de chaque appli', sub: 'Gaming, En jeu', words: 'volume mixer melangeur baisser monter couper musique spotify discord son bruit application', icon: 'gamepad', route: 'gaming', anchors: ['panel'] },
  { id: 'tonight', title: 'Choisir à quoi jouer ce soir', sub: 'Gaming', words: 'joue idee suggestion ennui quel jeu proposer conseil', icon: 'gamepad', route: 'gaming', anchors: ['tonight'] },
  { id: 'deals', title: 'Voir les promos de mes envies Steam', sub: 'Gaming', words: 'promo promotion solde soldes reduction prix pas cher acheter liste souhaits wishlist jeux', icon: 'gamepad', route: 'gaming', anchors: ['deals'] },
  { id: 'library', title: 'Voir tous mes jeux', sub: 'Gaming', words: 'bibliotheque steam liste jeu', icon: 'gamepad', route: 'gaming', anchors: ['library'] },
  { id: 'sessions', title: 'Voir mon temps de jeu', sub: 'Gaming', words: 'heures parties sessions joue semaine fps performances', icon: 'gamepad', route: 'gaming', anchors: ['sessions'] },
  { id: 'research', title: 'Demander un tuto pour un jeu', sub: 'Gaming', words: 'aide astuce guide soluce ia intelligence artificielle recherche youtube tutoriel build', icon: 'gamepad', route: 'gaming', anchors: ['research', 'library'] },
  { id: 'gaming-setup', title: 'Relier Steam', sub: 'Gaming', words: 'reglages connecter brancher cle api compte youtube regler', icon: 'gamepad', route: 'gaming', anchors: ['gaming-setup'] },
  // Editor
  { id: 'edit-vod', title: 'Découper une rediffusion Twitch', sub: 'Editor', words: 'couper montage monter clip telecharger vod live video sous titres musique texte', icon: 'scissors', route: 'editor', anchors: ['editor-vods'] },
  { id: 'clips', title: 'Voir les clips proposés après mon live', sub: 'Editor', words: 'clip clips tiktok short shorts moments forts meilleurs best of highlights chat emballe automatique decouper live', icon: 'scissors', route: 'editor', anchors: ['clips'] },
  { id: 'recordings', title: 'Monter un enregistrement OBS', sub: 'Editor', words: 'video montage couper decouper fichier dossier sous titres musique', icon: 'scissors', route: 'editor', anchors: ['recordings'] },
  { id: 'exports', title: 'Retrouver mes vidéos fabriquées', sub: 'Editor', words: 'exports montages mp4 terminees dossier', icon: 'scissors', route: 'editor', anchors: ['exports'] },
  { id: 'publish', title: 'Publier sur YouTube ou TikTok', sub: 'Editor', words: 'envoyer poster mettre ligne short shorts video partager upload', icon: 'scissors', route: 'editor', anchors: ['publish'] },
]

/** Actions faites sur place ; le titre dit ce qui va se passer, selon l'état actuel. */
export function actionCommands(s: { dark: boolean; text: Prefs['text']; menu: boolean; motion: boolean; ascii: boolean; hints: boolean }): Command[] {
  return [
    { id: 'assistant-tour', title: 'Voir tout ce que l’Assistant sait faire', sub: 'Visite en quelques exemples', words: 'visite guidee assistant tuto tutoriel capable exemples demander phrases apprendre decouvrir comment marche', icon: 'lookout', action: 'assistant-tour' },
    { id: 'do-tour', title: 'Refaire la visite guidée de Hune', sub: 'Tout de suite', words: 'tuto tutoriel aide debuter debutant apprendre decouvrir presentation bienvenue comment marche expliquer perdu profil', icon: 'help', action: 'tour' },
    { id: 'news', title: 'Voir les nouveautés de Hune', sub: 'Tout de suite', words: 'nouveaute nouveau quoi de neuf nouvelle version maj mise a jour changement changements notes numero historique ajoute', icon: 'help', action: 'news' },
    { id: 'do-theme', title: s.dark ? 'Passer en thème clair' : 'Passer en thème sombre', sub: 'Tout de suite', words: 'theme couleur couleurs sombre clair noir blanc nuit jour mode fond', icon: 'theme', action: 'theme' },
    { id: 'do-text', title: s.text === 'large' ? 'Remettre le texte en taille normale' : 'Agrandir le texte', sub: 'Tout de suite', words: 'taille police gros grand lire lisible zoom ecriture agrandir', icon: 'gear', action: 'text' },
    { id: 'do-text-small', title: s.text === 'small' ? 'Remettre le texte en taille normale' : 'Réduire le texte', sub: 'Tout de suite', words: 'taille police petit petite zoom ecriture diminuer', icon: 'gear', action: 'text-small' },
    { id: 'do-menu', title: s.menu ? 'Réduire le menu de gauche' : 'Agrandir le menu de gauche', sub: 'Tout de suite', words: 'cacher ranger icones masquer fermer ouvrir replier glisser barre laterale place fleche plein ecran', icon: 'gear', action: 'menu' },
    { id: 'edit-menu', title: 'Personnaliser le menu de gauche', sub: 'Tout de suite', words: 'choisir modules masquer cacher afficher enlever retirer remettre ranger organiser ordre deplacer renommer nom icone groupe famille espace aerer serre largeur elargir barre gauche', icon: 'gear', action: 'edit-menu' },
    { id: 'do-motion', title: s.motion ? 'Couper les animations' : 'Remettre les animations', sub: 'Tout de suite', words: 'animation mouvement bouge clignote arreter', icon: 'gear', action: 'motion' },
    { id: 'do-ascii', title: s.ascii ? 'Cacher les dessins en haut des pages' : 'Afficher les dessins en haut des pages', sub: 'Tout de suite', words: 'decor decors ascii fond', icon: 'gear', action: 'ascii' },
    { id: 'do-hints', title: s.hints ? 'Cacher les explications du menu' : 'Afficher les explications du menu', sub: 'Tout de suite', words: 'aide texte barre gauche', icon: 'gear', action: 'hints' },
  ]
}

export const staticCommands: Command[] = [...pages, ...places]

/** Proposés tant qu'on n'a rien tapé */
export const suggestedIds = ['tidy-now', 'slow', 'clean', 'protection', 'live', 'edit-vod', 'do-theme']
