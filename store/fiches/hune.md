# Fiche du Microsoft Store : Hune

Catégorie : Utilitaires et outils. Prix : gratuit. Confidentialité : <https://khoyez.me/hune/confidentialite.html>. Site et aide : <https://khoyez.me/hune/>, à mettre dans le champ « Website », jamais dans la description (Microsoft y refuse les adresses). Captures : 4 au moins, à faire sur la version finale.

## Français

**Description courte** : Ton PC, tes jeux, tes lives et tes vidéos dans une seule appli.

**Description**

Hune marche seul. Certaines fonctions, facultatives, utilisent un logiciel ou un service que tu as déjà : OBS Studio, Steam, Twitch, YouTube, TikTok, Discord, l'appli ntfy, ou une IA de ton choix. Les outils vidéo (FFmpeg, yt-dlp, whisper.cpp) sont téléchargés depuis leur page officielle quand tu t'en sers.

Hune réunit ce qu'on fait d'habitude avec dix logiciels et vingt onglets.

TON ORDINATEUR
- Comprends pourquoi ton PC rame, et fais de la place.
- Vois si quelque chose cloche côté sécurité.
- Un message te paraît louche ? Colle-le, Hune te dit ce qui doit t'alerter.
- Ouvre et ferme tes applis en un clic pour jouer, travailler ou te détendre.
- Range tout ce qui traîne, et rouvre-le plus tard.
- Allège une vidéo pour Discord, convertis une image, réunis des PDF.

JEUX ET VIDÉOS
- Trouve à quoi jouer ce soir selon le temps que tu as.
- Règle le son et lis ton chat par-dessus ton jeu.
- Pilote OBS et prépare ton live sans changer de fenêtre.
- Découpe tes rediffusions, ajoute textes et sous-titres, exporte en vertical.

Tape ce que tu veux faire avec Ctrl+K, Hune t'y emmène. En français et en anglais, en clair ou en sombre.

Pas de compte, pas de publicité : tes données restent sur ton PC.

Cette version du Microsoft Store ne demande jamais les droits administrateur. Elle ne mesure donc pas les images par seconde de tes jeux, ne montre pas les mots de passe ratés et ne bloque pas d'adresse IP. La version complète de Hune, gratuite aussi, le fait.

L'IA est facultative. Elle peut se tromper : vérifie ce qu'elle écrit. Pour signaler une réponse gênante, utilise « Un souci ? » dans les Réglages.

Pour retirer Hune : Paramètres de Windows, Applications, Hune, Désinstaller.

**Mots de recherche** : tableau de bord, nettoyer PC, OBS, Twitch, montage vidéo, sous-titres, sécurité

## English

**Short description**: Your PC, games, streams and videos in one app.

**Description**

Hune works on its own. Some optional features use software or a service you already have: OBS Studio, Steam, Twitch, YouTube, TikTok, Discord, the ntfy app, or an AI of your choice. The video tools (FFmpeg, yt-dlp, whisper.cpp) are downloaded from their official page when you use them.

Hune brings together what usually takes ten programs and twenty tabs.

YOUR COMPUTER
- Find out why your PC is slow, and free up space.
- See if something looks wrong on the security side.
- Got a suspicious message? Paste it, and Hune points out the warning signs.
- Open and close your apps in one click to play, work or relax.
- Put away everything lying around, and reopen it later.
- Shrink a video for Discord, convert a picture, merge PDFs.

GAMES AND VIDEOS
- Find what to play tonight based on the time you have.
- Set the sound and read your chat on top of your game.
- Control OBS and get your stream ready without switching windows.
- Cut your past streams, add text and subtitles, export in vertical.

Press Ctrl+K and type what you want to do: Hune takes you there. In English and French, light or dark.

No account, no ads: your data stays on your PC.

This Microsoft Store version never asks for administrator rights. So it does not measure your games' frames per second, show failed passwords or block IP addresses. The complete version of Hune, also free, does.

AI is optional. It can make mistakes: check what it writes. To report a problematic answer, use "Something wrong?" in Settings.

To remove Hune: Windows Settings, Apps, Hune, Uninstall.

**Search terms**: dashboard, clean PC, OBS, Twitch, video editor, subtitles, security

## À déclarer dans Partner Center

- **IA générative** : oui, facultative, éteinte tant que l'utilisateur n'en branche pas une. Signalement par « Un souci ? ».
- **Données personnelles** : oui (l'utilisateur peut écrire son e-mail dans « Un souci ? », et envoyer du texte à l'IA qu'il choisit).
- **Classement par âge** : répondre au questionnaire sans rien arrondir. Hune affiche le chat Twitch et peut envoyer des vidéos vers YouTube et TikTok.

**runFullTrust** (à coller) :

> Hune is a classic Win32 desktop app (a Go executable that serves its interface locally on 127.0.0.1). It needs runFullTrust to read hardware usage and the list of running programs, close apps at the user's request, control OBS Studio over its local WebSocket, run FFmpeg on the user's videos, and show a notification-area icon. It never asks for elevation.

**Notes pour l'équipe de vérification** (à coller) :

> No account is needed. Hune opens a small window: choose "App" to open the dashboard in its own window, or "Browser". All pages can be explored without connecting any service. Twitch, Steam, YouTube, TikTok, Discord, phone alerts and AI are optional and off by default. Closing the window leaves an icon near the clock; right-click it and choose "Quit" to exit. FFmpeg, yt-dlp, Deno and whisper.cpp are downloaded on demand from their official release pages, checked against their SHA-256 hash, and only used for the video features described in the listing. "Start with Windows" is off by default and uses the packaged startup task.
