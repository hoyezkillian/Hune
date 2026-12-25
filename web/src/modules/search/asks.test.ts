import { describe, expect, it } from 'vitest'
import { homeOverview } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoTidy } from '../../core/mockTidy'
import { demoObs } from '../../core/mockObs'
import { demoPanel } from '../../core/mockPanel'
import { choices, doablePhrases, toPicks } from './aiAsk'
import { understand, type AskContext } from './asks'
import { staticCommands } from './commands'

const ctx: AskContext = { modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: demoPanel.now, panel: true, tidy: demoTidy.state }
const obs = (o: Partial<typeof demoObs.state>): AskContext => ({ ...ctx, obs: { ...demoObs.state, ...o } })
const off = obs({ connected: false, running: false })
const onAir = obs({ streaming: true })
const ids = (q: string, c = ctx) => understand(q, c).asks.map((a) => a.id)
const title = (q: string, c = ctx) => understand(q, c).asks[0]?.title

describe('understand', () => {
  it('ne prend pas un verbe pour le nom d’une scène', () => {
    expect(ids('mot de passe')).not.toContain('ask-scene')
    expect(ids('mets pause')).toContain('ask-scene')
  })

  it.each([
    ['prépare mon live', 'ask-prepare-live'],
    ['tu peux préparer le stream stp', 'ask-prepare-live'],
    ['je vais streamer', 'ask-prepare-live'],
    ['mon pc rame', 'ask-slow'],
    ['pourquoi mon ordi est si lent ?', 'ask-slow'],
    ['nettoie mon pc', 'ask-clean'],
    ['fais de la place', 'ask-clean'],
    ['vide la corbeille', 'ask-empty-bin'],
    ['ouvre la corbeille', 'ask-open-bin'],
    ['redémarre mon pc', 'ask-restart'],
    ['éteins le PC', 'ask-shutdown'], ['tu peux éteindre mon ordi stp', 'ask-shutdown'], ['arrête mon pc', 'ask-shutdown'], ['ferme l’ordinateur', 'ask-shutdown'],
    ['mise à jour', 'ask-update'], ['mets à jour hune', 'ask-update'], ['est-ce que hune est à jour maj', 'ask-update'], ['mise à jour windows', 'ask-windows-update'], ['comment mettre à jour mon pc', 'ask-windows-update'],
    ['imprimante', 'ask-printers'], ['mon imprimante ne marche pas', 'ask-printers'],
    ['température', 'ask-temperature'], ['quelle est la température de mon pc', 'ask-temperature'], ['mon pc chauffe trop', 'ask-temperature'], ['température du processeur', 'ask-temperature'],
    ['mode jeu', 'ask-mode-game'],
    ['je veux jouer', 'ask-mode-game'],
    ['passe en mode travail', 'ask-mode-work'],
    ['lance mon live', 'ask-live-start'],
    ['mets la scène pause', 'ask-scene'],
    ['passe sur mon écran', 'ask-scene'],
    ['coupe mon micro', 'ask-sound-Micro'],
    ['coupe mon micro en live', 'ask-sound-Micro'],
    ['change le titre du live en On finit Malenia et on ferme Chrome', 'ask-title'],
    ['note une idée de stream : soirée horreur', 'ask-idea'],
    ['lance la sauvegarde photos', 'ask-backup'],
    ['lance elden ring', 'ask-game-1245620'],
    ['ouvre youtube', 'ask-apps'],
    ['range tout', 'ask-tidy'],
    ['ferme tout ce qui traîne', 'ask-tidy'],
    ['ferme mes onglets', 'ask-tidy'],
    ['range mon bureau', 'ask-tidy'],
    ['rouvre mes onglets', 'ask-tidy-back'],
    ['rouvre tout', 'ask-tidy-back'],
    ['compresse une vidéo pour Discord', 'ask-compress'],
    ['réduis mon clip pour discord', 'ask-compress'],
    ['convertis ma photo heic en jpg', 'ask-convert'],
    ['mets ma vidéo en mp4', 'ask-convert'],
    ['fusionne mes pdf', 'ask-pdf'],
    ['fais une capture d’écran', 'ask-capture'],
    ['range mes téléchargements', 'ask-sort-downloads'],
    ['télécharge ma vidéo tiktok', 'ask-video-link'],
    ['https://vm.tiktok.com/ZGabc123/', 'ask-video-link'],
    ['récupère https://www.youtube.com/watch?v=pas-comment', 'ask-video-link'],
  ])('« %s » propose %s', (q, id) => expect(ids(q)[0]).toBe(id))

  it('retrouve les applis par leur nom, à une faute près', () => {
    expect(title('ouvre spotify')).toBe('Ouvrir Spotify')
    expect(title('ouvre spotfy')).toBe('Ouvrir Spotify')
    expect(title('ferme chrome')).toBe('Fermer Google Chrome')
    expect(title('ferme discord, teams et chrome')).toBe('Fermer Discord, Microsoft Teams et Google Chrome')
    expect(title('ferme chrome et ouvre spotify')).toBe('Ouvrir Spotify, fermer Google Chrome')
    expect(title('ouvre netflix.com')).toBe('Ouvrir netflix.com')
    expect(understand('ferme spotify', ctx)).toEqual({ asks: [], note: 'Spotify n’est pas ouvert en ce moment.' })
  })

  it('règle le son de Windows, appli par appli', () => {
    const job = (q: string, c = ctx) => understand(q, c).asks[0]?.job
    expect(title('baisse spotify')).toBe('Mettre le son de Spotify à 13 %')
    expect(title('baisse un peu la musique')).toBe('Mettre le son de Spotify à 13 %')
    expect(title('mets discord à 30')).toBe('Mettre le son de Discord à 30 %')
    expect(title('mets spotify plus fort')).toBe('Mettre le son de Spotify à 45 %')
    expect(title('baisse le son du jeu')).toBe('Mettre le son de ELDEN RING à 40 %')
    expect(title('baisse le son')).toBe('Mettre le son du PC à 50 %')
    expect(job('volume à 40 %')).toMatchObject({ kind: 'volume', id: '', volume: 40 })
    // l'appli nommée passe avant le son envoyé dans OBS
    expect(ids('coupe le son de spotify')).toEqual(['ask-volume-spotify'])
    expect(job('coupe discord')).toMatchObject({ id: 'discord', muted: true })
    expect(job('remets le son de chrome')).toMatchObject({ id: 'chrome', muted: false })
    expect(understand('coupe le son de chrome', ctx)).toMatchObject({ asks: [], note: 'Le son de Google Chrome est déjà coupé.' })
    expect(ids('coupe le son')).toContain('ask-volume-')
    expect(ids('coupe le son', off)).toEqual(['ask-volume-'])
  })

  it('ouvre et ferme le panneau', () => {
    expect(understand('ouvre le panneau hune', ctx).asks[0].job).toEqual({ kind: 'panel', open: true })
    expect(understand('ferme le panneau', ctx).asks[0].job).toEqual({ kind: 'panel', open: false })
    expect(ids('ouvre le panneau de configuration')).not.toContain('ask-panel')
  })

  it.each(['baisse', 'baisse la luminosité', 'baisse le son du live', 'coupe tout sauf discord', 'ne baisse pas spotify', 'comment couper le son de discord', 'monter une vidéo', 'mets spotify', 'le panneau', 'baisse tout sauf spotify', 'mets le son à 300'])(
    '« %s » ne touche pas au son ni au panneau', (q) => expect(ids(q).filter((i) => i.startsWith('ask-volume') || i === 'ask-panel')).toEqual([]))

  // Le plus important : ne jamais proposer d'agir à contresens.
  it.each([
    'ne ferme pas chrome', 'ferme tout sauf chrome', 'range tout sauf chrome', 'ne range pas mes onglets', 'comment ranger mes onglets', 'range mes photos', 'ferme tous les jeux', 'onglets', 'comment fermer chrome', 'chrome', 'antivirus', 'réglages', 'à quoi je joue ce soir', 'prévoir un live', 'lancer une vidéo de mon ancien live',
    'n’éteins pas le pc', 'comment éteindre mon pc', 'éteins le pc dans 1 heure', 'éteins le pc quand le téléchargement est fini', 'éteins l’écran du pc', 'éteins', 'pc', 'éteins tout sauf le pc', 'ferme les applis du pc',
    'quelle température fait-il dehors', 'mets à jour chrome', 'ne mets pas à jour windows', 'imprimante 3d',
    'ne vide pas la corbeille', 'comment redémarrer mon pc', 'recevoir une notification quand mon live commence', 'couper une vidéo', 'thème sombre', 'mode soirée', 'changer le titre', 'ferme', 'ouvre', '',
  ])('« %s » ne propose rien', (q) => expect(ids(q)).toEqual([]))

  it('demande un accord avant de fermer, supprimer, redémarrer ou passer en direct', () => {
    const risky = ['mode', 'prepare-live', 'live-start', 'live-stop', 'empty-bin', 'restart', 'shutdown', 'title', 'obs-quit', 'tidy']
    const asks = ['mode jeu', 'prépare mon live', 'lance mon live', 'vide la corbeille', 'redémarre mon pc', 'éteins mon pc', 'range tout', 'ferme chrome', 'ferme chrome et ouvre spotify', 'ferme obs', 'change le titre en Test'].flatMap((q) => understand(q, ctx).asks)
      .concat(understand('arrête le live', onAir).asks)
    expect(asks.length).toBeGreaterThanOrEqual(10)
    for (const a of asks) if (risky.includes(a.job.kind) || (a.job.kind === 'apps' && a.job.close.length)) expect(a.confirm, a.id).toBeDefined()
    expect(understand('ouvre spotify', ctx).asks[0].confirm).toBeUndefined()
    expect(understand('ferme chrome', ctx).asks[0].confirm?.warning).toContain('onglets')
  })

  it('range ce qui est proposé, et rien d’autre', () => {
    const job = (q: string, c = ctx) => understand(q, c).asks[0]?.job
    expect(job('range tout')).toMatchObject({ kind: 'tidy', request: { apps: ['winword', 'epicgameslauncher', 'ms-teams', 'notepad'], choices: {} } })
    expect(job('ferme mes onglets')).toMatchObject({ request: { apps: [] } })
    expect(job('range mes applis')).toMatchObject({ request: { tabs: [] } })
    expect(understand('range tout', { ...ctx, tidy: { ...demoTidy.state, live: true } })).toMatchObject({ asks: [], note: expect.stringContaining('live') })
    expect(understand('rouvre tout', { ...ctx, tidy: { ...demoTidy.state, stashes: [] } })).toMatchObject({ asks: [], note: expect.stringContaining('Rien') })
  })

  it('garde le lien collé en entier, et seulement YouTube ou TikTok', () => {
    const url = 'https://www.tiktok.com/@moi/video/7300000000000000000?is_from_webapp=1&sender_device=pc'
    expect(understand(`récupère ${url} stp`, ctx).asks[0].job).toMatchObject({ route: 'tools', link: url })
    expect(ids('ouvre https://www.youtube.com/watch?v=abc')).toEqual(['ask-apps'])
    expect(ids('https://exemple.fr/tiktok.com/video')).toEqual([])
    expect(ids('https://faux-tiktok.com/video')).toEqual([])
    expect(ids('ne compresse pas ma vidéo')).toEqual([])
    expect(ids('coupe la vidéo')).toEqual([])
  })

  it('suit l’état d’OBS', () => {
    expect(ids('lance mon live', off)).toEqual(['ask-prepare-live'])
    expect(understand('prépare mon live', off).asks[0].job).toMatchObject({ launchObs: true, close: [{ label: 'Google Chrome' }, { label: 'Epic Games Launcher' }] })
    expect(ids('lance obs', off)).toEqual(['ask-obs'])
    expect(understand('lance obs', ctx)).toEqual({ asks: [], note: 'OBS est déjà ouvert.' })
    expect(ids('arrête le live')).toEqual([])
    expect(ids('arrête le live', onAir)).toEqual(['ask-live-stop'])
    expect(ids('lance mon live', onAir)).toEqual([])
    expect(ids('ferme obs', onAir)).toEqual([])
    expect(ids('coupe mon micro', off)).toEqual([])
  })

  it('ne propose rien d’impossible hors de Windows ou avant d’avoir lu le PC', () => {
    const none: AskContext = { modes: { available: false, modes: [], last: null }, choices: null, obs: null, live: null, backups: [], games: [], now: null, panel: false, tidy: null }
    for (const q of ['ouvre youtube', 'ferme chrome', 'mode jeu', 'coupe mon micro', 'lance elden ring', 'baisse spotify', 'baisse le son', 'ouvre le panneau']) expect(ids(q, none), q).toEqual([])
    expect(understand('prépare mon live', { ...ctx, modes: none.modes }).asks[0].confirm?.close).toEqual([])
  })

  it('remplace des résultats qui existent', () => {
    const known = new Set([...staticCommands.map((c) => c.id), ...ctx.backups.map((b) => `backup-${b.id}`), ...ctx.games.map((g) => `game-${g.appId}`)])
    for (const c of [ctx, off, onAir]) for (const q of [...doablePhrases, 'lance obs', 'ferme obs', 'lance la sauvegarde photos', 'lance elden ring', 'ouvre la corbeille', 'mets la scène pause']) {
      for (const id of understand(q, c).asks.flatMap((a) => a.replaces ?? [])) expect(known, id).toContain(id)
    }
  })
})

describe('AI picks', () => {
  it('ne garde que des places de la liste', () => {
    expect(toPicks([0, 999, -1])).toEqual([{ phrase: 'mon pc rame' }])
    expect(toPicks([choices.length - 1])).toEqual([{ command: staticCommands.at(-1)?.id }])
    expect(choices.length).toBeLessThanOrEqual(200) // limite de l'agent (ask.go)
  })
  it('chaque phrase est comprise dans au moins une situation', () => {
    const muted = obs({ sounds: [{ name: 'Micro', kind: 'mic', muted: true, volume: 80 }] })
    const evening: AskContext = { ...ctx, modes: { ...modesOverview, modes: modesOverview.modes.map((m) => ({ ...m, configured: true })) } }
    for (const p of doablePhrases) expect([ctx, onAir, muted, evening].some((c) => understand(p, c).asks.length > 0), p).toBe(true)
  })
})
