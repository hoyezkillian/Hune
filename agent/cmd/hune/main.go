// hune : le programme à lancer sur chaque machine à surveiller.
// Il mesure la machine, expose l'API et sert le dashboard : double-clic, et le navigateur s'ouvre.
//
// Configuration par variables d'environnement (toutes optionnelles) :
//
//	HUNE_ADDR             adresse d'écoute (défaut 127.0.0.1:8484 = accessible depuis ce PC uniquement)
//	HUNE_TOKEN            jeton secret ; sinon il est lu ou créé dans HUNE_TOKEN_FILE
//	HUNE_TOKEN_FILE       défaut : <dossier de config utilisateur>/hune/token
//	HUNE_ALLOWED_ORIGINS  sites autorisés en CORS, séparés par des virgules (défaut http://localhost:5173, pour le dev)
//	HUNE_NO_BROWSER       mettre à 1 pour ne rien ouvrir au démarrage
//	HUNE_OPEN             "app" ou "web" pour sauter la fenêtre de choix
//	HUNE_DATA_DIR         dossier de l'historique et des réglages (défaut : celui du jeton)
//	HUNE_DISCORD_WEBHOOK  adresse du webhook Discord des alertes (sinon réglée depuis l'interface)
//	HUNE_STEAM_PATH       dossier de Steam s'il n'est pas trouvé tout seul
//	HUNE_TWITCH_CLIENT_ID, HUNE_TWITCH_CLIENT_SECRET  application Twitch (sinon réglée depuis l'interface)
//	HUNE_ALLOWED_HOSTS    noms de domaine acceptés en plus (ex. acer-serveur.tail1234.ts.net), séparés par des virgules
//	HUNE_TRUST_PROXY      mettre à 1 derrière Caddy ou Tailscale Serve (lit l'IP du visiteur dans X-Forwarded-For)
//	HUNE_PASSWORD_HASH    empreinte bcrypt du mot de passe (sinon lue dans auth.json, créée par -set-password)
//
// Options en ligne de commande (utilisées par le bouton « Relancer en admin ») :
//
//	-addr, -token-file    remplacent HUNE_ADDR et HUNE_TOKEN_FILE
//	-restart              attendre que l'ancienne copie libère le port, sans rouvrir de fenêtre
//	-background           démarrer près de l'horloge sans rien ouvrir (lancement avec Windows, package autostart)
//	-set-password         définir le mot de passe de connexion (accès par le réseau), puis quitter
//	-panel                interne : la fenêtre du panneau par-dessus les jeux (package panel)
//	-do, -target          faire une seule action puis quitter (copie lancée en admin, package actions)
//
// Mode mot de passe : dès qu'un mot de passe est défini, la page ne contient plus le jeton
// et il faut se connecter. Il est obligatoire pour écouter ailleurs que sur 127.0.0.1.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"github.com/hoyezkillian/hune/agent/internal/appdir"
	"github.com/hoyezkillian/hune/agent/internal/env"
	"github.com/hoyezkillian/hune/agent/internal/i18n"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/hoyezkillian/hune/agent/internal/actions"
	"github.com/hoyezkillian/hune/agent/internal/alerts"
	"github.com/hoyezkillian/hune/agent/internal/api"
	"github.com/hoyezkillian/hune/agent/internal/ask"
	"github.com/hoyezkillian/hune/agent/internal/auth"
	"github.com/hoyezkillian/hune/agent/internal/autostart"
	"github.com/hoyezkillian/hune/agent/internal/brief"
	"github.com/hoyezkillian/hune/agent/internal/care"
	"github.com/hoyezkillian/hune/agent/internal/challenge"
	"github.com/hoyezkillian/hune/agent/internal/clips"
	"github.com/hoyezkillian/hune/agent/internal/console"
	"github.com/hoyezkillian/hune/agent/internal/editor"
	"github.com/hoyezkillian/hune/agent/internal/elevate"
	"github.com/hoyezkillian/hune/agent/internal/gaming"
	"github.com/hoyezkillian/hune/agent/internal/history"
	"github.com/hoyezkillian/hune/agent/internal/home"
	"github.com/hoyezkillian/hune/agent/internal/launcher"
	"github.com/hoyezkillian/hune/agent/internal/live"
	"github.com/hoyezkillian/hune/agent/internal/modes"
	"github.com/hoyezkillian/hune/agent/internal/notices"
	"github.com/hoyezkillian/hune/agent/internal/panel"
	"github.com/hoyezkillian/hune/agent/internal/reminders"
	"github.com/hoyezkillian/hune/agent/internal/safefile"
	"github.com/hoyezkillian/hune/agent/internal/savings"
	"github.com/hoyezkillian/hune/agent/internal/scam"
	"github.com/hoyezkillian/hune/agent/internal/security"
	"github.com/hoyezkillian/hune/agent/internal/server"
	"github.com/hoyezkillian/hune/agent/internal/shortcuts"
	"github.com/hoyezkillian/hune/agent/internal/system"
	"github.com/hoyezkillian/hune/agent/internal/text"
	"github.com/hoyezkillian/hune/agent/internal/tidy"
	"github.com/hoyezkillian/hune/agent/internal/toolbox"
	"github.com/hoyezkillian/hune/agent/internal/transfer"
	"github.com/hoyezkillian/hune/agent/internal/tray"
	"github.com/hoyezkillian/hune/agent/internal/trial"
	"github.com/hoyezkillian/hune/agent/internal/twitch"
	"github.com/hoyezkillian/hune/agent/internal/update"
	"github.com/hoyezkillian/hune/agent/internal/voice"
	"github.com/hoyezkillian/hune/agent/internal/webui"
	"golang.org/x/term"
)

// version est remplie à la compilation par scripts/build.sh (-ldflags "-X main.version=v0.4.0").
var version = "dev"

func main() {
	// flag lit les options passées au programme (ex. hune.exe -restart).
	// Les variables d'environnement servent de valeurs par défaut.
	isTrial := trial.Is(version)
	defaultAddr := trial.InstalledAddr
	if isTrial {
		appdir.UseTrial()
		defaultAddr = trial.Addr
	}
	addrFlag := flag.String("addr", envOr("HUNE_ADDR", defaultAddr), "adresse d'écoute")
	tokenFlag := flag.String("token-file", envOr("HUNE_TOKEN_FILE", defaultTokenFile()), "fichier du jeton")
	restart := flag.Bool("restart", false, "relance (en admin) : attendre que le port se libère")
	background := flag.Bool(strings.TrimPrefix(autostart.Flag, "-"), false, "démarrer sans ouvrir de fenêtre (lancement avec Windows)")
	setPassword := flag.Bool("set-password", false, "définir le mot de passe de connexion, puis quitter")
	do := flag.String("do", "", "interne : faire une action (package actions), puis quitter")
	target := flag.String("target", "", "interne : cible de -do")
	panelWindow := flag.Bool("panel", false, "interne : fenêtre du panneau (package panel)")
	ear := flag.Bool("ear", false, "interne : écrire ce qui est dit au micro (package voice)")
	flag.Parse()
	if *ear {
		os.Exit(voice.RunEar())
	}
	if *panelWindow {
		os.Exit(panel.RunWindow())
	}
	if *do != "" {
		os.Exit(actions.RunElevated(*do, *target))
	}
	// Sous Windows, pas de fenêtre noire : on écrit dans le terminal s'il y en a un
	// (lancement depuis PowerShell), et -set-password en ouvre un pour poser sa question.
	console.Attach(*setPassword)
	addr, tokenFile := *addrFlag, *tokenFlag
	origins := strings.Split(envOr("HUNE_ALLOWED_ORIGINS", "http://localhost:5173"), ",")
	dataDir := envOr("HUNE_DATA_DIR", filepath.Dir(tokenFile))
	authFile := filepath.Join(dataDir, "auth.json")
	i18n.Load(dataDir)

	if *setPassword {
		if err := askPassword(authFile); err != nil {
			fail("mot de passe : %v", err)
		}
		fmt.Println(i18n.T("Mot de passe enregistré. Relance l'agent : la page demandera désormais de se connecter."))
		return
	}

	// Connexion par mot de passe : obligatoire dès qu'on écoute sur le réseau,
	// car la page servie contiendrait sinon le jeton, lisible par tout visiteur.
	authStore, err := auth.Load(authFile, env.Get("HUNE_TRUST_PROXY") == "1")
	if err != nil {
		fail("auth.json : %v", err)
	}
	passwordMode := authStore.Enabled()
	// Derrière un proxy (HUNE_ALLOWED_HOSTS / HUNE_TRUST_PROXY), l'agent écoute en local
	// mais reçoit des visiteurs extérieurs : même règle.
	remote := !isLoopback(addr) || env.Get("HUNE_ALLOWED_HOSTS") != "" || env.Get("HUNE_TRUST_PROXY") == "1"
	if remote && !passwordMode {
		fail("accès par le réseau demandé (%s), mais aucun mot de passe n'est défini.\nDéfinis-le d'abord : hune -set-password", addr)
	}

	token, err := loadOrCreateToken(tokenFile)
	if err != nil {
		fail("jeton : %v", err)
	}

	// On ouvre le port avant tout : si l'agent tourne déjà, on ouvre juste le navigateur.
	// Lors d'une relance, l'ancienne copie met une fraction de seconde à s'arrêter : on patiente.
	wait := time.Duration(0)
	if *restart {
		wait = 15 * time.Second
	}
	ln, err := listenWithRetry(addr, wait)
	if err != nil {
		if *background {
			return // déjà lancé : au démarrage de Windows, on n'ouvre rien
		}
		if isLoopback(addr) && !*restart {
			fmt.Println(i18n.T("Hune semble déjà lancé : ouverture du dashboard."))
			if passwordMode {
				_ = launcher.OpenBrowser("http://" + addr)
			} else {
				startUI("http://" + addr)
			}
			return
		}
		fail("impossible d'écouter sur %s : %v", addr, err)
	}

	// Version d'essai : fermer le Hune installé, puis repartir d'une copie de ses réglages.
	if isTrial && !*restart && !trial.Start(appdir.Installed(), dataDir, version) {
		return
	}

	// Réglages retrouvés depuis un fichier : à poser avant que les modules ne lisent les leurs.
	restored := transfer.Apply(dataDir)
	i18n.Load(dataDir) // la langue fait partie des réglages retrouvés

	// ctx est annulé quand on fait Ctrl + C : tout s'arrête proprement.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()

	// Une mesure toutes les 2 s, 150 points gardés = les 5 dernières minutes.
	collector := system.NewCollector(2*time.Second, 150)
	go collector.Run(ctx) // "go" lance la boucle en parallèle (une goroutine)

	// Sécurité : connexions toutes les 5 s, antivirus / services / journal toutes les 30 s.
	sec := security.NewCollector(5*time.Second, 30*time.Second)
	go sec.Run(ctx)

	// Petites notifications dans la page de Hune, et notifications Windows (notices.go).
	noticesMod := notices.New(filepath.Join(dataDir, "notices.json"))
	noticesMod.Toast = tray.Notify

	// Historique (SQLite) et alertes Discord, rangés à côté du jeton.
	notifier, err := alerts.New(filepath.Join(dataDir, "config.json"), sec.Report().MachineID)
	if err != nil {
		log.Printf("alertes : %v", err)
	}
	var hist api.HistorySource
	var store *history.Store
	if store, err = history.Open(filepath.Join(dataDir, "history.db")); err != nil {
		log.Printf("historique désactivé : %v", err)
		store = nil
	} else {
		defer store.Close()
		hist = store
		go func() {
			time.Sleep(3 * time.Second) // laisser le collecteur faire son premier relevé
			history.Record(ctx, store, sec, 30*time.Second, func(added []security.Event) {
				noticeAlerts(noticesMod, added)
				notifier.Notify(ctx, added)
			})
		}()
	}

	// emit range des événements venus d'autres modules (HUNE Network…) dans l'historique,
	// et alerte sur Discord pour ceux qui sont nouveaux. Sans base, pas d'alerte
	// (on ne saurait pas dire ce qui a déjà été envoyé).
	emit := func(evs []security.Event) {
		if store == nil {
			return
		}
		added, err := store.Add(ctx, evs)
		if err != nil {
			log.Printf("historique : %v", err)
			return
		}
		if len(added) > 0 {
			noticeAlerts(noticesMod, added)
			notifier.Notify(ctx, added)
		}
	}

	// Échecs de connexion au dashboard : dans l'historique, et sur Discord au blocage.
	machineID := sec.Report().MachineID
	authStore.OnFailure = func(f auth.Failure) {
		now := time.Now().UTC()
		ev := security.Event{ID: fmt.Sprintf("web-login-%s-%d", f.IP, now.UnixNano()), Time: now, Kind: "login_failed", Severity: "warning",
			MachineID: machineID, SourceIP: f.IP, Method: "web", Message: text.Count(f.Count, "Mot de passe du dashboard incorrect (%d essai(s) en 15 min)")}
		if f.Locked {
			ev.Kind, ev.Severity = "lockout", "critical"
			ev.Message = "Adresse bloquée 15 min après 5 mauvais mots de passe sur le dashboard"
		}
		emit([]security.Event{ev})
	}

	// Agir depuis une alerte : bloquer une adresse, fermer un programme, relancer un service…
	actionsMod, err := actions.New(filepath.Join(dataDir, "actions.json"), sec, emit)
	if err != nil {
		log.Printf("actions : %v", err)
	}
	sec.SetBlocked(actionsMod.IsBlocked)
	go actionsMod.Reapply(ctx)

	// « Tu as économisé » : les applis et les onglets que Hune évite d'ouvrir (savings.go).
	savingsMod, err := savings.New(filepath.Join(dataDir, "savings.db"))
	if err != nil {
		log.Printf("compteur : %v", err)
	}

	// HUNE Network : processus gourmands, alertes de ressources, sauvegardes.
	homeMod, err := home.New(collector, filepath.Join(dataDir, "backups.json"), emit)
	if err != nil {
		log.Printf("sauvegardes : %v", err)
	}
	homeMod.OnBackup = func() { savingsMod.Done("backup") }
	go homeMod.Run(ctx)

	// Ton serveur, à côté de ce PC : rien ne se lance tant qu'aucun n'est relié (Réglages, Comptes et services).
	serverMod, err := server.New(filepath.Join(dataDir, "server.json"))
	if err != nil {
		log.Printf("serveur : %v", err)
	}
	serverMod.Run(ctx)

	// HUNE Studio : chaîne Twitch, historique des lives, planning et idées.
	twitchMod, err := twitch.New(filepath.Join(dataDir, "twitch.json"), filepath.Join(dataDir, "twitch.db"))
	if err != nil {
		log.Printf("twitch : %v", err)
	}

	// HUNE Gaming : bibliothèque Steam, objectifs, builds, recherche de tutos et IA.
	gamingMod, err := gaming.New(filepath.Join(dataDir, "gaming.json"), filepath.Join(dataDir, "gaming.db"))
	if err != nil {
		log.Printf("gaming : %v", err)
	}
	go gamingMod.Run(ctx)
	// Sessions de jeu : détectées toutes seules, avec la charge du PC pendant la partie.
	go gamingMod.TrackSessions(ctx, func() (float64, float64) {
		mt := collector.Metrics()
		ram := 0.0
		if mt.RAMTotalGB > 0 {
			ram = mt.RAMUsedGB / mt.RAMTotalGB * 100
		}
		return mt.CPUPercent, ram
	})

	// Rappels : prévenus à l'heure, même en jeu et même si la page est fermée.
	remindersMod := reminders.New(filepath.Join(dataDir, "reminders.json"))
	noticesMod.Pinned = pinnedReminders(remindersMod)
	noticesMod.Playing = func(ctx context.Context) bool { return len(gamingMod.CurrentExes(ctx)) > 0 }
	remindersMod.OnRing = ringReminder(ctx, noticesMod, func() { savingsMod.Done("reminder") })
	remindersMod.Try = func(game bool) {
		noticesMod.Try(i18n.T("Rappel"), i18n.T("C’est un essai : tes rappels arriveront comme ça."), game)
	}
	go remindersMod.Run(ctx)

	// Brief du matin : le point sur tous les modules, chaque jour à l'heure choisie.
	briefMod := brief.New(filepath.Join(dataDir, "brief.json"),
		briefSources{collector: collector, sec: sec, store: store, home: homeMod, twitch: twitchMod, gaming: gamingMod}.gather,
		briefAI(gamingMod))
	go briefMod.Run(ctx)

	// Mode Live : préparation, OBS, annonce Discord, suivi et rapport après chaque live.
	challengeMod := challenge.New(filepath.Join(dataDir, "challenge.json"), twitchMod.ChatKey(), func() string { // le défi montré aux viewers
		if s := gamingMod.CurrentSession(); s != nil {
			return s.Name
		}
		return ""
	})
	liveMod := live.New(filepath.Join(dataDir, "live.json"), liveDeps(collector, sec, homeMod, twitchMod, gamingMod, challengeMod))
	liveMod.ServeChallenge(localURL(addr) + "/challenge-obs?k=" + twitchMod.ChatKey())
	liveMod.ServeChat(localURL(addr) + "/chat-obs?k=" + twitchMod.ChatKey())

	// Modes en un clic : Jeu, Travail, Soirée (ouvrir et fermer des applis).
	modesMod := modes.New(filepath.Join(dataDir, "modes.json"), launcher.OpenBrowser)
	go modesMod.Warm(ctx) // la liste des applis est prête avant qu'on ouvre la page

	// Panneau par-dessus tout, même en jeu : son par appli, chat, scènes, performances.
	panelMod := panel.New(filepath.Join(dataDir, "panel.json"), localURL(addr)+"/#/panel", filepath.Join(dataDir, "panel"),
		panelStats(collector, gamingMod))
	panelDone := make(chan struct{})
	go func() { defer close(panelDone); panelMod.Run(ctx) }()

	// Tout ranger : fermer ce qui traîne, mettre les onglets de côté, tout rouvrir plus tard.
	tidyMod := tidy.New(filepath.Join(dataDir, "tidy.json"), localURL(addr), tidy.Deps{
		Apps: modesMod, OpenURL: launcher.OpenBrowser, Live: liveMod.IsLive, GameExes: gamingMod.CurrentExes,
	})
	tidyMod.OnTidied = savingsMod.Closed
	go tidyMod.Run(ctx)

	// HUNE Editor : découpe des VOD Twitch (listées par HUNE Studio) et des enregistrements OBS.
	editorMod := editor.New(filepath.Join(dataDir, "editor.json"), func(ctx context.Context) []editor.Vod {
		var out []editor.Vod
		for _, v := range twitchMod.Overview(ctx).Vods {
			out = append(out, editor.Vod{ID: v.ID, Title: v.Title, URL: v.URL, ThumbnailURL: v.ThumbnailURL, DurationSeconds: v.DurationSeconds, CreatedAt: v.CreatedAt})
		}
		return out
	})
	editorMod.Fonts = webui.Fonts()

	// Outils : compresser, convertir, PDF, vidéo par son lien, capture d'écran, rangement.
	// ffmpeg et yt-dlp sont ceux de HUNE Editor.
	toolboxMod := toolbox.New(dataDir, toolbox.Deps{Tool: editorMod.Tool, Local: !passwordMode})
	toolDone := noticeTask(noticesMod)
	countTool := countToolbox(savingsMod)
	toolboxMod.OnDone = func(kind string) { countTool(kind); toolDone(kind) }

	// Parler à l'Assistant : un petit programme à part (hune -ear) écrit la phrase sur ce PC.
	voiceMod := voice.New(filepath.Join(dataDir, "voice.json"), voiceDeps(!passwordMode, filepath.Join(dataDir, "tools", "voice"), panelMod, liveMod, modesMod, noticesMod))

	// Raccourcis clavier et Stream Deck : les actions viennent du Mode Live, des modes et des outils.
	shortcutsMod := shortcuts.New(filepath.Join(dataDir, "shortcuts.json"), filepath.Join(dataDir, "deck.json"), localURL(addr),
		voiceShortcuts{voiceMod}, panelShortcuts{panelMod}, liveShortcuts{liveMod}, challengeShortcuts{challengeMod}, modeShortcuts{modesMod}, toolShortcuts{toolboxMod})
	liveMod.OnSceneRenamed = func(from, to string) { shortcutsMod.Rename("scene:"+from, "scene:"+to) }
	modesMod.OnDone = countModes(savingsMod)
	shortcutsMod.OnDone = countShortcuts(savingsMod)
	go shortcutsMod.Run(ctx)

	// Mon PC : nettoyage du disque et « Pourquoi mon PC rame ? ».
	careMod := care.New(careDeps(collector, homeMod, gamingMod))

	// Clips proposés après un live : les moments où le chat Twitch s'emballe.
	clipsMod, err := clips.New(filepath.Join(dataDir, "clips.db"), clipDeps(editorMod, twitchMod))
	if err != nil {
		log.Printf("clips : %v", err)
	}
	go clipsMod.Run(ctx)

	// Notifications du téléphone : live qui démarre, vidéo envoyée, messages du chat.
	liveMod.OnStart = phoneLive(ctx, notifier, twitchMod)
	uploadToPhone := phoneUpload(ctx, notifier)
	editorMod.OnUpload = func(r editor.UploadResult) {
		uploadToPhone(r)
		noticeUpload(noticesMod, r)
		countUpload(savingsMod, r)
	}
	countEdit := countEditor(savingsMod)
	editorMod.OnDone = func(kind string) { countEdit(kind); toolDone(kind) }
	go liveMod.Run(ctx) // après OnStart
	toPhone := phoneChat(ctx, notifier)
	twitchMod.OnMessage = func(c twitch.ChatMessage) {
		clipsMod.Record(c.Time, c.Login, c.Text)
		toPhone(c)
	}
	go twitchMod.Run(ctx) // après OnMessage, pour ne manquer aucun message

	// Mise à jour depuis l'interface : la nouvelle version reprend le port, le jeton et les droits.
	go func() {
		time.Sleep(time.Minute) // l'ancienne copie (.old) doit d'abord s'être arrêtée
		update.Cleanup()
	}()
	relaunch := func(exe string) error {
		cmd := exec.Command(exe, "-restart", "-addr", addr, "-token-file", tokenFile)
		if err := cmd.Start(); err != nil {
			return err
		}
		fmt.Println(i18n.T("  Hune redémarre."))
		go func() { time.Sleep(300 * time.Millisecond); stop() }()
		return nil
	}
	updateMod := &update.Module{Version: version, Restart: relaunch}

	// Sauvegarder ses réglages et les retrouver ailleurs : le retour se fait au redémarrage.
	transferMod := &transfer.Module{Dir: dataDir, Version: version, Last: restored,
		Busy: func() string {
			switch {
			case liveMod.IsLive():
				return "Un live est en cours. Réessaie quand il sera terminé."
			case editorMod.Working() || toolboxMod.Working():
				return "Une vidéo ou un fichier est en préparation. Réessaie quand ce sera fini."
			}
			return ""
		},
		Restart: func() error {
			exe, err := os.Executable()
			if err != nil {
				return err
			}
			return relaunch(exe)
		}}

	// En mode mot de passe, la page ne reçoit pas le jeton, et la fenêtre de choix
	// (qui le contient aussi) n'est pas servie : elle ne sert que sur le PC lui-même.
	uiToken := token
	var launcherUI http.Handler = launcher.Handler(token, version)
	if passwordMode {
		uiToken, launcherUI = "", nil
	}

	// Liens externes vers le navigateur par défaut, sauf en mode mot de passe (la page peut
	// alors être sur un téléphone : ouvrir un onglet sur le PC n'aurait pas de sens).
	var openURL func(string) error
	if !passwordMode {
		openURL = launcher.OpenBrowser
	}

	// La version d'essai ne touche pas au lancement avec Windows, qui est celui du vrai Hune.
	startupVersion := version
	if isTrial {
		startupVersion = "dev"
	}

	srv := &http.Server{
		Handler: api.NewHandler(collector, api.Config{
			Token:          token,
			AllowedOrigins: origins,
			AllowedHosts:   allowedHosts(addr),
			UI:             webui.Handler(uiToken, isTrial),
			Launcher:       launcherUI,
			Auth:           authStore,
			Security:       sec,
			History:        hist,
			Alerts:         notifier,
			Server:         serverMod,
			Modules:        []api.Module{i18n.Module{Dir: dataDir}, noticesMod, remindersMod, homeMod, serverMod, actionsMod, twitchMod, gamingMod, briefMod, liveMod, challengeMod, modesMod, panelMod, voiceMod, tidyMod, shortcutsMod, editorMod, clipsMod, careMod, toolboxMod, savingsMod, updateMod, transferMod, autostart.New(startupVersion), scam.New(localAI(gamingMod)), ask.New(askAI(gamingMod))},
			Watch:          savingsMod.Watch(savingsRules(func() bool { return twitchMod.LiveNow() != nil })),
			Launch: func(mode string) error {
				if mode == "show" {
					return launcher.Show("http://" + addr)
				}
				return launcher.Open(launcher.Mode(mode), "http://"+addr)
			},
			OpenURL:      openURL,
			OpenIn:       launcher.OpenIn,
			KnownBrowser: launcher.KnownBrowser,
			Elevate: func() error {
				// Avec HUNE_TOKEN, la copie admin (lancée par Windows, sans nos variables
				// d'environnement) n'aurait pas le même jeton : on ne propose pas la relance.
				if env.Get("HUNE_TOKEN") != "" {
					return elevate.ErrUnsupported
				}
				err := elevate.Relaunch([]string{"-restart", "-addr", addr, "-token-file", tokenFile})
				if err == nil {
					fmt.Println(i18n.T("  Relance en administrateur : cette fenêtre va se fermer."))
					go func() {
						time.Sleep(300 * time.Millisecond) // le temps d'envoyer la réponse à la page
						stop()
					}()
				}
				return err
			},
		}),
		ReadHeaderTimeout: 5 * time.Second,
	}
	go func() {
		<-ctx.Done()
		challengeMod.Close()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	url := "http://" + addr
	fmt.Println()
	fmt.Println(i18n.T("  Hune est lancé."))
	fmt.Printf("  Dashboard : %s\n", url)
	fmt.Println(i18n.T("  Pour l'arrêter : clic droit sur son icône près de l'horloge > Quitter (ou Ctrl + C ici)."))
	fmt.Println()

	// Icône près de l'horloge Windows : clic = rouvrir le dashboard, clic droit = Quitter.
	notice := "Hune tourne en arrière-plan. Retrouve-le ici, près de l'horloge : clic pour l'ouvrir, clic droit pour le quitter."
	if isTrial {
		notice = "Version d'essai ouverte. Tes réglages sont une copie : ton Hune habituel ne change pas. Pour finir, clic droit ici, puis Quitter."
	}
	if *restart || *background {
		notice = "" // relance (admin, mise à jour) ou démarrage avec Windows : l'utilisateur sait déjà où il est
	}
	trayDone := make(chan struct{})
	go func() {
		defer close(trayDone)
		tray.Run(ctx, tray.Options{
			Tooltip: "Hune " + version,
			Notice:  i18n.T(notice),
			OnOpen: func() {
				if passwordMode {
					_ = launcher.OpenBrowser(url)
				} else if !launcher.ShowOpen() { // déjà ouvert : le remettre devant
					startUI(url)
				}
			},
			OnQuit: stop,
		})
	}()

	// Lors d'une relance, la page déjà ouverte se reconnecte : pas de nouvelle fenêtre.
	if env.Get("HUNE_NO_BROWSER") != "1" && !*restart && !*background && !passwordMode {
		go func() {
			time.Sleep(300 * time.Millisecond)
			startUI(url)
		}()
	}

	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fail("%v", err)
	}
	<-panelDone
	// Laisser l'icône se retirer de la zone de notification avant de quitter.
	select {
	case <-trayDone:
	case <-time.After(2 * time.Second):
	}
}

// defaultTokenFile range le jeton dans le dossier de configuration de l'utilisateur
// (Windows : %AppData%\hune\token), pour qu'il soit le même quel que soit
// l'endroit d'où on lance le .exe. L'ancien dossier dash-safety y est déplacé tout seul.
func defaultTokenFile() string {
	dir := appdir.Dir()
	if dir == "" {
		return ".hune-token"
	}
	return filepath.Join(dir, "token")
}

// loadOrCreateToken utilise HUNE_TOKEN s'il existe, sinon lit le fichier,
// sinon génère un jeton aléatoire et l'enregistre (lisible par toi seul).
func loadOrCreateToken(path string) (string, error) {
	if t := strings.TrimSpace(env.Get("HUNE_TOKEN")); t != "" {
		return t, nil
	}
	if b, err := os.ReadFile(path); err == nil {
		if t := strings.TrimSpace(string(b)); t != "" {
			return t, nil
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	token := hex.EncodeToString(buf)
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return "", err
	}
	if err := safefile.Write(path, []byte(token+"\n"), 0o600); err != nil {
		return "", err
	}
	return token, nil
}

// listenWithRetry ouvre le port, en réessayant pendant `wait` s'il est encore pris.
func listenWithRetry(addr string, wait time.Duration) (net.Listener, error) {
	deadline := time.Now().Add(wait)
	for {
		ln, err := net.Listen("tcp", addr)
		if err == nil || time.Now().After(deadline) {
			return ln, err
		}
		time.Sleep(200 * time.Millisecond)
	}
}

// allowedHosts : noms acceptés dans l'en-tête Host quand on écoute en local.
// Si on écoute sur une autre adresse (serveur), la vérification est désactivée.
// HUNE_ALLOWED_HOSTS ajoute des noms (le domaine servi par Caddy ou Tailscale).
func allowedHosts(addr string) []string {
	if !isLoopback(addr) {
		return nil
	}
	hosts := []string{"localhost", "127.0.0.1", "::1"}
	for _, h := range strings.Split(env.Get("HUNE_ALLOWED_HOSTS"), ",") {
		if h = strings.ToLower(strings.TrimSpace(h)); h != "" {
			hosts = append(hosts, h)
		}
	}
	return hosts
}

// askPassword demande le mot de passe deux fois, sans l'afficher à l'écran.
func askPassword(path string) error {
	read := func(prompt string) (string, error) {
		fmt.Print(i18n.T(prompt))
		if term.IsTerminal(int(os.Stdin.Fd())) {
			b, err := term.ReadPassword(int(os.Stdin.Fd()))
			fmt.Println()
			return string(b), err
		}
		var line string // pas de terminal (Docker, script) : lecture d'une ligne
		_, err := fmt.Scanln(&line)
		return line, err
	}
	pw, err := read(fmt.Sprintf("Nouveau mot de passe (%d caractères minimum) : ", auth.MinLength))
	if err != nil {
		return err
	}
	again, err := read("Encore une fois : ")
	if err != nil {
		return err
	}
	if pw != again {
		return errors.New("les deux saisies sont différentes")
	}
	if err := auth.SetPassword(path, pw); errors.Is(err, auth.ErrTooShort) {
		return fmt.Errorf("trop court : %d caractères minimum", auth.MinLength)
	} else if err != nil {
		return err
	}
	fmt.Println(i18n.T(fmt.Sprintf("Enregistré dans %s", path)))
	return nil
}

func isLoopback(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// startUI ouvre la fenêtre de choix « Application / Navigateur ».
// Sans navigateur Chromium (Chrome, Edge…), ou avec HUNE_OPEN, on ouvre directement le dashboard.
func startUI(url string) {
	var err error
	switch mode := env.Get("HUNE_OPEN"); {
	case mode == "app" || mode == "web":
		err = launcher.Open(launcher.Mode(mode), url)
	case launcher.CanOpenApp():
		err = launcher.OpenLauncherWindow(url+"/launcher", 980, 640)
	default:
		err = launcher.OpenBrowser(url)
	}
	if err != nil {
		fmt.Println(i18n.T(fmt.Sprintf("  Ouvre %s dans ton navigateur.", url)))
	}
}

// fail affiche l'erreur et attend Entrée : en double-clic, la fenêtre ne se ferme pas avant qu'on ait pu lire.
func fail(format string, args ...any) {
	log.Print(i18n.T(fmt.Sprintf(format, args...)))
	// Sans terminal (double-clic sur le .exe), l'erreur s'affiche dans une boîte de dialogue.
	console.Alert("Hune", i18n.T(fmt.Sprintf(format, args...)))
	if runtime.GOOS == "windows" && term.IsTerminal(int(os.Stdin.Fd())) {
		fmt.Println(i18n.T("Appuie sur Entrée pour fermer."))
		_, _ = fmt.Scanln()
	}
	os.Exit(1)
}

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(env.Get(key)); v != "" {
		return v
	}
	return fallback
}
