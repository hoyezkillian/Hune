import { describe, expect, it } from 'vitest'
import { defaultPrefs } from '../../core/prefs'
import { homeOverview } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoObs } from '../../core/mockObs'
import { demoPanel } from '../../core/mockPanel'
import { demoShortcuts } from '../../core/mockShortcuts'
import { demoTidy } from '../../core/mockTidy'
import { twitchOverview } from '../../core/mockTwitch'
import { defaultBoard } from '../overview/layout'
import { understand, type AskContext } from './asks'
import { readKeys, shortcutFor } from './deeds'
import { grasp } from './english'

const ctx: AskContext = {
  modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: demoPanel.now, panel: true, tidy: demoTidy.state,
  twitch: { ...twitchOverview, plans: [{ ...twitchOverview.plans[0], start: '2026-12-28T18:00:00Z' }] }, goals: gamingOverview.goals,
  look: { prefs: { ...defaultPrefs }, theme: 'dark', board: defaultBoard() }, today: new Date(2026, 11, 26, 10, 0),
}
const first = (q: string, c = ctx) => understand(q, c).asks[0]
const deed = (q: string, c = ctx) => { const job = (understand(q, c).asks[0] ?? grasp(q, c).asks[0])?.job; return job?.kind === 'deed' ? job.deed : null }

describe('tout le reste, demandé en une phrase', () => {
  it.each([
    // OBS et live
    ['enregistre ma partie', { do: 'record', on: true }], ['lance l’enregistrement', { do: 'record', on: true }], ['arrête l’enregistrement', { do: 'record', on: false }], ['start recording', { do: 'record', on: true }], ['stop recording', { do: 'record', on: false }],
    ['ajoute une mort', { do: 'challenge', what: 'death' }], ['+1 boss', { do: 'challenge', what: 'boss' }], ['add a death to my challenge', { do: 'challenge', what: 'death' }], ['boss battu : le Roi sans nom', { do: 'challenge', what: 'boss', name: 'le Roi sans nom' }], ['I beat the boss Malenia', { do: 'challenge', what: 'boss', name: 'Malenia' }], ['ajoute une victoire', { do: 'challenge', what: 'win' }], ['+3 défaites', { do: 'challenge', what: 'loss', by: 3 }], ['enlève une mort', { do: 'challenge', what: 'death', by: -1 }], ['add a win', { do: 'challenge', what: 'win' }], ['remove 2 deaths', { do: 'challenge', what: 'death', by: -2 }], ['ajoute un saut raté dans mon défi', { do: 'challenge', what: 'saut raté' }], ['ajoute un compteur de victoires', { do: 'challenge-add', name: 'victoires' }], ['ajoute un compteur de sauts ratés à mon défi', { do: 'challenge-add', name: 'sauts ratés' }], ['add a death counter to my challenge', { do: 'challenge-add', name: 'death' }], ['nouvelle tentative', { do: 'challenge', what: 'attempt' }], ['ajoute mon défi dans la scène Pause', { do: 'item-new', scene: 'Pause', what: 'challenge' }],
    ['garde ce moment', { do: 'replay' }], ['save that moment', { do: 'replay' }], ['affiche obs', { do: 'obs-window', show: true }], ['cache OBS', { do: 'obs-window', show: false }],
    ['mets la transition fondu', { do: 'transition', name: 'Fondu' }], ['mets mon micro à 80 %', { do: 'obs-volume', name: 'Micro', volume: 80 }], ['monte mon micro', { do: 'obs-volume', name: 'Micro', volume: 100 }],
    ['crée une scène pause', { do: 'scene-new', template: 'pause' }], ['create a chatting scene', { do: 'scene-new', template: 'chat' }], ['crée mes scènes', { do: 'scene-new', template: 'pack' }],
    ['supprime la scène Discussion', { do: 'scene-delete', name: 'Discussion' }], ['renomme la scène Pause en Je reviens', { do: 'scene-rename', from: 'Pause', to: 'Je reviens' }],
    ['cache ma webcam', { do: 'item-show', scene: 'En jeu', name: 'Webcam', visible: false }], ['hide my webcam', { do: 'item-show', visible: false }],
    ['ajoute ma webcam dans la scène Pause', { do: 'item-new', scene: 'Pause', what: 'webcam' }], ['ajoute le chat dans la scène Pause', { do: 'item-new', scene: 'Pause', what: 'chat' }], ['ajoute le texte « Je ne suis pas là » dans la scène Pause', { do: 'item-new', scene: 'Pause', what: 'text', text: 'Je ne suis pas là' }],
    ['coupe l’annonce discord', { do: 'discord-live', which: 'announce', on: false }], ['active le récap discord', { do: 'discord-live', which: 'recap', on: true }],
    ['garde mon live en petit', { do: 'mini', video: true }], ['mets le chat en petit en haut à gauche', { do: 'mini', chat: true, corner: 'tl' }],
    ['prévois un live le 28 décembre à 21h', { do: 'plan', start: new Date(2026, 11, 28, 21), title: 'Live', game: '' }], ['prévois un live le 28/12 à 21h', { do: 'plan', start: new Date(2026, 11, 28, 21), title: 'Live' }],
    ['prévois un live le 31 à 21h sur Elden Ring', { do: 'plan', start: new Date(2026, 11, 31, 21), title: 'Live ELDEN RING', game: 'ELDEN RING' }], ['prévois un live lundi 4 à 21h', { do: 'plan', start: new Date(2027, 0, 4, 21), title: 'Live' }],
    ['prévois un live demain à 21h sur Elden Ring', { do: 'plan', start: new Date(2026, 11, 27, 21), title: 'Live ELDEN RING', game: 'ELDEN RING', minutes: 180 }],
    ['plan a stream tomorrow at 9pm for 2 hours', { do: 'plan', start: new Date(2026, 11, 27, 21), minutes: 120 }],
    ['annule mon live du 28 décembre', { do: 'plan-remove', id: 'p1' }], ['annule mon prochain live', { do: 'plan-remove', id: 'p1' }], ['supprime l’idée tier list', { do: 'idea-remove', id: 'i3' }],
    ['mets un live lundi à 20h30 sur hades 2 dans le planning', { do: 'plan', start: new Date(2026, 11, 28, 20, 30), title: 'Live Hades II', game: 'Hades II' }], ['prévois un live warthunder demain à 21h', { do: 'plan', title: 'Live warthunder', game: '' }],
    // PC
    ['fais une capture dans 5 secondes', { do: 'capture', delay: 5 }], ['capture une zone de l’écran', { do: 'snip' }], ['take a screenshot in 5 seconds', { do: 'capture', delay: 5 }],
    ['bloque l’adresse 185.220.101.4', { do: 'ip', block: true, ip: '185.220.101.4' }], ['unblock 185.220.101.4', { do: 'ip', block: false, ip: '185.220.101.4' }],
    ['réactive le pare-feu', { do: 'firewall' }], ['ouvre l’antivirus', { do: 'defender' }], ['fais mon brief', { do: 'brief', discord: false }], ['envoie le brief sur discord', { do: 'brief', discord: true }],
    ['mets le brief à 7h', { do: 'brief-hour', hour: 7 }], ['send my brief on discord every day', { do: 'brief-discord', on: true }],
    ['sauvegarde C:\\Users\\moi\\Photos dans D:\\Copies tous les jours', { do: 'backup-new', input: { name: 'Photos', source: 'C:\\Users\\moi\\Photos', destination: 'D:\\Copies', everyHours: 24, keep: 7 } }],
    ['supprime la sauvegarde photos', { do: 'backup-remove', name: 'Photos' }], ['annule le rangement des téléchargements', { do: 'undo-sort' }],
    // Réglages
    ['affiche mon serveur', { do: 'server', on: true }], ['montre mon serveur à côté de mon PC', { do: 'server', on: true }], ['masque mon serveur', { do: 'server', on: false }], ['show my server', { do: 'server', on: true }], ['hide the server', { do: 'server', on: false }],
    ['lance Hune avec Windows', { do: 'autostart', on: true }], ['ne lance plus Hune avec Windows', { do: 'autostart', on: false }], ['start Hune with Windows', { do: 'autostart', on: true }], ['installe la mise à jour de Hune', { do: 'update' }], ['relance Hune en administrateur', { do: 'elevate' }],
    ['teste mon téléphone', { do: 'phone-test' }], ['coupe les notifications du téléphone', { do: 'phone-off' }], ['active les notifications du chat sur mon téléphone', { do: 'phone-kind', kind: 'chat', on: true }], ['teste discord', { do: 'discord-test' }],
    ['envoie seulement les alertes graves', { do: 'severity', critical: true }], ['cache le panneau dans mon live', { do: 'panel-set', patch: { hidden: true } }],
    ['mets le panneau en blanc', { do: 'panel-set', patch: { look: 'light' } }], ['mets l’opacité du panneau à 60 %', { do: 'panel-set', patch: { opacity: 60 } }], ['ajoute ma caméra dans le panneau', { do: 'panel-set', patch: { cam: true } }],
    ['enlève la caméra du panneau', { do: 'panel-set', patch: { cam: false } }], ['sépare le chat et la caméra du panneau', { do: 'panel-set', patch: { cam: true, keepChat: true, layout: 'split' } }], ['set the panel to white', { do: 'panel-set', patch: { look: 'light' } }],
    ['mets le panneau aux couleurs de hune', { do: 'panel-set', patch: { look: 'hune' } }], ['remets la taille d’origine du panneau', { do: 'panel-set', patch: { reset: true } }],
    ['mets le raccourci ctrl + maj + h pour le panneau', { do: 'key', keys: 'Ctrl+Shift+H', what: 'panneau' }], ['enlève le raccourci du micro', { do: 'key', keys: '', what: 'micro' }],
    ['ajoute Spotify au mode travail', { do: 'mode-edit', mode: 'work', open: { add: [{ kind: 'app', name: 'Spotify' }] } }], ['retire Discord du mode jeu', { do: 'mode-edit', mode: 'game' }], ['add Spotify to work mode', { do: 'mode-edit', mode: 'work' }],
    ['montre-moi ce que tu sais faire', { do: 'tour', assistant: true }], ['show me what you can do', { do: 'tour', assistant: true }], ['Show me what you can do!', { do: 'tour', assistant: true }],
    ['quoi de neuf ?', { do: 'news' }], ['montre-moi les nouveautés de Hune', { do: 'news' }], ["what's new?", { do: 'news' }], ['what’s new in Hune', { do: 'news' }], ['show me the release notes', { do: 'news' }],
    ['refais la visite', { do: 'tour' }], ['personnalise le menu', { do: 'edit-menu' }], ['ouvre les réglages', { do: 'go', route: 'settings' }], ['va dans Gaming', { do: 'go', route: 'gaming' }], ['go to settings', { do: 'go', route: 'settings' }], ['ouvre mon planning', { do: 'go', route: 'stream', anchors: ['planning'] }],
    ['open Spotify when I’m in work mode', { do: 'mode-edit', mode: 'work' }], ['mets ctrl+maj+h pour ouvrir le panneau', { do: 'key', keys: 'Ctrl+Shift+H' }], ['coupe les notifications', { do: 'phone-off' }], ['relie mon téléphone', { do: 'go', anchors: ['phone'] }], ['mets hune à jour', { do: 'update' }],
    // Jeux, vidéos, notes
    ['ajoute du pain à ma liste', { do: 'memo', text: 'pain' }], ['ajoute youtube à mes liens', { do: 'link-add', url: 'https://youtube.com/' }],
    ['cherche les promos steam', { do: 'deals' }], ['ajoute un objectif sur Elden Ring : battre Malenia sans tricher', { do: 'goal', appId: 1245620, title: 'battre Malenia sans tricher' }], ['télécharge ma dernière vod', { do: 'vod' }],
    ['rappelle-moi de lancer le live à 20 h', { do: 'remind', text: 'Lancer le live', at: new Date(2026, 11, 26, 20), repeat: '' }], ['remind me to start the stream at 8pm', { do: 'remind', text: 'Start the stream', at: new Date(2026, 11, 26, 20) }],
    ['rappelle-moi d’acheter du pain', { do: 'memo', text: 'acheter du pain' }], ['mes rappels', { do: 'remind-list' }],
    ['note que je dois acheter du pain', { do: 'memo', text: 'je dois acheter du pain' }], ['note : ne pas oublier le mail', { do: 'memo', text: 'ne pas oublier le mail' }], ['remember to buy bread', { do: 'memo', text: 'buy bread' }], ['lis mes notes', { do: 'memo-read' }], ['efface mon pense-bête', { do: 'memo-clear' }],
    ['ajoute wikipedia.org à mes liens', { do: 'link-add', url: 'https://wikipedia.org/' }], ['retire github.com de mes liens', { do: 'link-remove' }],
  ])('« %s »', (q, want) => expect(deed(q)).toMatchObject(want))

  it.each(['supprime la scène Discussion', 'crée mes scènes', 'bloque l’adresse 1.2.3.4', 'annule mon prochain live', 'supprime l’idée tier list', 'supprime la sauvegarde photos', 'installe la mise à jour de Hune', 'relance Hune en administrateur', 'coupe les notifications du téléphone', 'active les notifications du chat sur mon téléphone', 'efface mon pense-bête', 'envoie le brief sur discord'])(
    '« %s » attend un accord', (q) => expect(first(q)?.confirm).toBeTruthy())

  it.each([
    'show me what you can do on Twitch', 'le panneau est noir', 'mets le panneau à 300 %', 'ne mets pas le panneau en blanc', 'mets une caméra dans la scène du panneau', 'don’t show me what you can do', 'quoi de neuf sur Twitch ?', 'what’s new on YouTube?', 'ne montre pas les nouveautés', 'n’enregistre pas ma partie', 'comment enregistrer ma partie ?', 'ne bloque pas 1.2.3.4', 'comment couper mon pare-feu', 'ne note rien', 'pourquoi mon brief est vide', 'est-ce que mon téléphone reçoit les alertes ?', 'comment prévoir un live demain à 21h',
    'supprime toutes mes sauvegardes', 'supprime mon jeu', 'supprime mes photos', 'téléphone', 'discord', 'don’t record my game', 'how do I hide my webcam?', 'bloque ma sœur', 'garde', 'mon live', 'raccourci', 'j’ai battu ma sœur', 'comment battre le boss Malenia ?', 'n’ajoute pas une mort', 'comment ajouter une mort ?', 'n’ajoute pas de victoire', 'change le fond derrière moi', 'mets une photo derrière ma webcam', 'une nouvelle tentative de connexion', 'mort', 'ouvre la page 3 de mon pdf', 'supprime toutes les scènes', 'enregistre',
  ])('« %s » ne fait rien', (q) => { expect(deed(q)).toBeNull() })

  it('protège le PC et le live', () => {
    expect(understand('coupe le pare-feu', ctx)).toMatchObject({ asks: [], note: expect.stringContaining('jamais') })
    expect(understand('désactive l’antivirus', ctx).asks).toEqual([])
    expect(understand('supprime la scène Discussion', { ...ctx, obs: { ...demoObs.state, streaming: true } }).asks).toEqual([])
    expect(understand('prévois un live demain', ctx).note).toMatch(/heure/)
    expect(understand('ouvre une fois mon planning', { ...ctx, obs: null })).toBeTruthy()
    expect(understand('enregistre ma partie', { ...ctx, obs: { ...demoObs.state, connected: false } }).note).toMatch(/OBS/)
  })

  it('laisse leur sens aux demandes d’avant', () => {
    const id = (q: string) => first(q)?.id
    expect(id('note une idée de stream : soirée horreur')).toBe('ask-idea')
    expect(id('fais une capture d’écran')).toBe('ask-capture')
    expect(id('mets la scène pause')).toBe('ask-scene')
    expect(id('coupe mon micro')).toBe('ask-sound-Micro')
    expect(id('lance la sauvegarde photos')).toBe('ask-backup')
    expect(id('range mes téléchargements')).toBe('ask-sort-downloads')
    expect(id('mise à jour')).toBe('ask-update')
    expect(id('ouvre youtube')).toBe('ask-apps')
    expect(id('mode jeu')).toBe('ask-mode-game')
    expect(id('ouvre discord')).toBe('ask-apps')
  })

  it('lit une touche et trouve son action', () => {
    expect(readKeys('mets alt ctrl F9 pour le live')?.keys).toBe('Ctrl+Alt+F9')
    expect(readKeys('mets un raccourci pour le live')).toBeNull()
    const { actions } = demoShortcuts.state
    expect(shortcutFor('panneau', actions)?.id).toBe('panel:toggle')
    expect(shortcutFor('couper micro', actions)?.id).toBe('sound:Micro')
    expect(shortcutFor('parler à Hune', actions)?.id).toBe('voice:toggle')
    expect(shortcutFor('scene pause', actions)?.id).toBe('scene:Pause')
    expect(shortcutFor('mode jeu', actions)?.id).toBe('mode:game')
    expect(shortcutFor('cuisine', actions)).toBeNull()
  })
})
