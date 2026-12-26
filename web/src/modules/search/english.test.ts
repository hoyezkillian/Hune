import { describe, expect, it } from 'vitest'
import { homeOverview } from '../../core/mock'
import { gamingOverview } from '../../core/mockGaming'
import { liveOverview } from '../../core/mockLive'
import { modeChoices, modesOverview } from '../../core/mockModes'
import { demoTidy } from '../../core/mockTidy'
import { demoObs } from '../../core/mockObs'
import { demoPanel } from '../../core/mockPanel'
import words from '../../i18n/en/search.json'
import { doablePhrases } from './aiAsk'
import type { AskContext } from './asks'
import { toFrench, understandEnglish } from './english'

const ctx: AskContext = { modes: modesOverview, choices: modeChoices, obs: demoObs.state, live: liveOverview, backups: homeOverview.backups, games: gamingOverview.library, now: demoPanel.now, panel: true, tidy: demoTidy.state }
const obs = (o: Partial<typeof demoObs.state>): AskContext => ({ ...ctx, obs: { ...demoObs.state, ...o } })
const onAir = obs({ streaming: true })
const ids = (q: string, c = ctx) => understandEnglish(q, c).asks.map((a) => a.id)
const title = (q: string) => understandEnglish(q, ctx).asks[0]?.title
const english = words as Record<string, string>

describe('demandes en anglais', () => {
  it.each([
    ['prepare my stream', 'ask-prepare-live'], ['get my stream ready', 'ask-prepare-live'], ["I'm going to stream", 'ask-prepare-live'],
    ['my PC is slow', 'ask-slow'], ['why is my computer so slow?', 'ask-slow'], ['my laptop is lagging', 'ask-slow'],
    ['clean my pc', 'ask-clean'], ['clean up my PC', 'ask-clean'], ['free up space', 'ask-clean'], ['make some room', 'ask-clean'],
    ['empty the recycle bin', 'ask-empty-bin'], ['empty the trash', 'ask-empty-bin'], ['open the recycle bin', 'ask-open-bin'],
    ['restart my pc', 'ask-restart'], ['please reboot my computer', 'ask-restart'],
    ['shut down my pc', 'ask-shutdown'], ['turn off my computer', 'ask-shutdown'], ['please power off the laptop', 'ask-shutdown'],
    ['update', 'ask-update'], ['check for updates', 'ask-update'], ['update hune', 'ask-update'], ['windows update', 'ask-windows-update'], ['update my pc', 'ask-windows-update'],
    ['printer', 'ask-printers'], ['my printer doesn’t work', 'ask-printers'], ['temperature', 'ask-temperature'], ['my pc is too hot', 'ask-temperature'], ['how hot is my gpu', 'ask-temperature'], ['cpu temperature', 'ask-temperature'],
    ['game mode', 'ask-mode-game'], ['switch to game mode', 'ask-mode-game'], ['I want to play', 'ask-mode-game'], ['work mode', 'ask-mode-work'],
    ['go live', 'ask-live-start'], ['start my stream', 'ask-live-start'],
    ['switch to the pause scene', 'ask-scene'], ['mute my mic', 'ask-sound-Micro'], ['turn off my microphone', 'ask-sound-Micro'], ['turn my mic off', 'ask-sound-Micro'],
    ['change the title of my stream to We finish Malenia and close Chrome', 'ask-title'], ['set my stream title to No sleep', 'ask-title'],
    ['note a stream idea: horror night', 'ask-idea'],
    ['back up photos', 'ask-backup'], ['play elden ring', 'ask-game-1245620'], ['launch Elden Ring', 'ask-game-1245620'], ['open youtube', 'ask-apps'],
    ['tidy everything', 'ask-tidy'], ['tidy up everything', 'ask-tidy'], ['close everything', 'ask-tidy'], ['close all my tabs', 'ask-tidy'], ['tidy my desktop', 'ask-tidy'], ['put my tabs away', 'ask-tidy'],
    ['reopen my tabs', 'ask-tidy-back'], ['bring back my tabs', 'ask-tidy-back'],
    ['compress a video for Discord', 'ask-compress'], ['make my clip smaller', 'ask-compress'], ['shrink this image', 'ask-compress'],
    ['convert my heic photo to jpg', 'ask-convert'], ['turn my video into mp4', 'ask-convert'], ['merge my pdfs', 'ask-pdf'], ['take a screenshot', 'ask-capture'],
    ['sort my downloads', 'ask-sort-downloads'], ['tidy my downloads', 'ask-sort-downloads'], ['download my tiktok video', 'ask-video-link'],
    ['save https://vm.tiktok.com/ZGabc123/', 'ask-video-link'], ['open the panel', 'ask-panel'],
  ])('« %s » propose %s', (q, id) => expect(ids(q)[0], toFrench(q)).toBe(id))

  it('applis et son', () => {
    expect(title('close chrome and open spotify')).toBe('Ouvrir Spotify, fermer Google Chrome')
    expect(title('could you close Discord, Teams and Chrome please')).toBe('Fermer Discord, Microsoft Teams et Google Chrome')
    expect(title('turn off chrome')).toBe('Fermer Google Chrome')
    expect(title('turn spotify down')).toBe('Mettre le son de Spotify à 13 %')
    expect(title('set discord to 30%')).toBe('Mettre le son de Discord à 30 %')
    expect(title('turn up spotify')).toBe('Mettre le son de Spotify à 45 %')
    expect(title('turn the volume down')).toBe('Mettre le son du PC à 50 %')
    expect(title('mute discord')).toBe('Couper le son de Discord')
    expect(understandEnglish('unmute chrome', ctx).asks[0]?.job).toMatchObject({ id: 'chrome', muted: false })
    expect(ids('end my stream', onAir)).toEqual(['ask-live-stop'])
    expect(understandEnglish('change my stream title to Not without you', ctx).asks[0].job).toMatchObject({ only: true, details: { title: 'Not without you' } })
  })

  // Le plus important : ne jamais proposer d'agir à contresens.
  it.each([
    "don't close chrome", 'don’t close chrome', 'dont close chrome', 'do not close chrome', 'please never close chrome', 'close everything except chrome', 'close everything but chrome', 'close all but chrome',
    'close all apps apart from chrome', 'tidy everything except chrome', "don't tidy my tabs", 'how do I close chrome', 'how to tidy my tabs', 'tell me how to close chrome', 'should I close chrome?', 'can I close chrome', 'what closes chrome',
    'keep chrome open', 'leave everything open', 'close chrome when I finish', 'close chrome if spotify is open', 'tidy my photos', 'close all games', 'tabs', 'chrome', 'close', 'open', 'plan a stream', 'watch my old streams',
    "don't shut down my pc", 'how do I shut down my pc', 'shut down my pc in 1 hour', 'shut down my pc when I finish', 'update chrome', 'turn off my pc screen',
    "don't empty the recycle bin", 'how do I restart my pc', "don't restart my pc", 'never go live', "don't start my stream", 'get a notification when my stream starts', 'dark theme', 'change the title', 'do not mute my mic',
    "don't turn down spotify", 'turn everything down except spotify', 'open the control panel', "I can't close chrome", 'chrome won’t open', 'instead of chrome open nothing', '',
  ])('« %s » ne propose rien', (q) => expect(ids(q), toFrench(q)).toEqual([]))

  it('retrouve une scène au nom anglais', () => {
    const c = obs({ scenes: ['My screen', 'Starting', 'In game'].map((name) => ({ ...demoObs.state.scenes[0], name })), current: 'Starting' })
    expect(understandEnglish('switch to my screen', c).asks[0]?.job).toEqual({ kind: 'scene', name: 'My screen' })
  })

  it('les exemples cliquables sont compris', () => {
    for (const fr of ['Prépare mon live', 'Mon PC rame', 'Range tout', 'Compresse une vidéo pour Discord', 'Ouvre YouTube', 'Vide la corbeille']) {
      expect(ids(english[fr] ?? fr), english[fr]).not.toEqual([])
    }
  })
  it('les phrases proposées par l’IA aussi', () => {
    const muted = obs({ sounds: [{ name: 'Micro', kind: 'mic', muted: true, volume: 80 }] })
    const evening: AskContext = { ...ctx, modes: { ...modesOverview, modes: modesOverview.modes.map((m) => ({ ...m, configured: true })) } }
    for (const p of doablePhrases) {
      const q = english[p] ?? p
      expect([ctx, onAir, muted, evening].some((c) => ids(q, c).length > 0), `${q} (${p})`).toBe(true)
    }
  })
})
