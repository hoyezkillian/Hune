// Mode Live de la démo : prêt à lancer, avec le rapport du dernier live.
import type { LiveOverview, LiveSample, TwitchCategory } from './types'

const start = new Date(Date.now() - 26 * 3_600_000)
start.setMinutes(0, 0, 0)
const at = (min: number) => new Date(start.getTime() + min * 60_000).toISOString()

// 2 h 14 de live : spectateurs qui montent, une coupure réseau à 1 h 02
const samples: LiveSample[] = Array.from({ length: 135 }, (_, m) => {
  const viewers = Math.round(14 + 34 * Math.sin((Math.PI * m) / 160))
  return {
    t: at(m), viewers, cpu: 38 + (m % 7) * 2 + (m > 100 && m < 104 ? 50 : 0), ram: 61, obsCpu: 6.5, fps: 60, kbps: 6000,
    dropped: m < 62 ? 0 : 640, total: m * 3600, renderSkipped: 0, renderTotal: m * 3600, encodeSkipped: 0, encodeTotal: m * 3600,
    game: 'ELDEN RING', gameFps: 59, gpuTemp: 72,
  }
})

export const liveOverview: LiveOverview = {
  active: false,
  start: null,
  source: '',
  title: '',
  game: '',
  recent: null,
  now: null,
  obs: { configured: true, connected: true, error: '', stats: null },
  twitch: { channel: 'keywoz', title: 'Malenia sans invocation, ce soir on la couche', game: 'ELDEN RING', connected: true },
  heavy: [
    { name: 'chrome.exe', count: 24, cpuPercent: 7.4, ramMb: 2380, checked: true },
    { name: 'EpicGamesLauncher.exe', count: 3, cpuPercent: 3.2, ramMb: 410, checked: true },
    { name: 'Discord.exe', count: 6, cpuPercent: 1.1, ramMb: 920, checked: false },
  ],
  checks: [
    { level: 'ok', text: 'OBS est prêt' },
    { level: 'ok', text: 'Compte Twitch connecté' },
    { level: 'ok', text: 'Discord sera prévenu au début du live' },
    { level: 'warning', text: '3 programmes gourmands ouverts' },
  ],
  settings: { obsAddr: 'localhost:4455', obsPassword: true, announce: true, announceHint: '…r2Lk', announceText: '🔴 **{chaine}** est en live : {titre}\n🎮 {jeu}\n{lien}', recap: true, recapHint: '…x9Qa' },
  description: '',
  discordError: '',
  reports: [{
    id: 'demo', title: 'Malenia sans invocation (tentative 14)', game: 'ELDEN RING', start: at(0), end: at(134), minutes: 134,
    peakViewers: Math.max(...samples.map((x) => x.viewers)), peakAt: at(80), avgViewers: 31, droppedPct: 0.1, renderPct: 0, encodePct: 0, cpuAvg: 44.2, cpuMax: 93.1, avgKbps: 6000,
    gameFpsAvg: 58.7, gpuTempMax: 74, hasObs: true, level: 'warning',
    verdict: 'Courte coupure de connexion pendant le live, 0,1 % d’images perdues en tout. Si ça revient, passe en câble.',
    moments: [
      { at: at(62), offsetMinutes: 62, kind: 'network', level: 'warning', text: 'Connexion : 18 % d’images perdues pendant cette minute', viewers: 41 },
      { at: at(80), offsetMinutes: 80, kind: 'peak', level: 'ok', text: 'Pic à 48 spectateurs', viewers: 48 },
      { at: at(101), offsetMinutes: 101, kind: 'cpu', level: 'warning', text: 'Processeur à 93 %', viewers: 44 },
    ],
    samples,
  }],
}

/** Quelques catégories de Twitch, pour essayer la recherche */
export const demoCategories: TwitchCategory[] = ['ELDEN RING', 'Minecraft', 'VALORANT', 'League of Legends', 'Grand Theft Auto V', 'Fortnite', 'Hades II', 'War Thunder', 'Just Chatting']
  .map((name, i) => ({ id: String(i + 1), name, boxArtUrl: '' }))
