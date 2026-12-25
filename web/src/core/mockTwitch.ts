// Données fictives de HUNE Studio (site de démo).
import type { TwitchOverview } from './types'

const h = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString()
/** Dans n jours, à une heure ronde du soir */
const evening = (days: number, hour: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.toISOString() }
// pas de vraies miniatures en démo : l'interface affiche un cadre à la place
const thumb = (_seed: string) => ''

export const twitchOverview: TwitchOverview = {
  configured: true,
  channel: 'keywoz',
  clientHint: '…demo',
  account: { login: 'keywoz' },
  authError: '',
  error: '',
  updatedAt: h(0),
  user: { login: 'keywoz', displayName: 'Keywoz', description: 'Souls-like, rogue-like et soirées chill. Live en français.', profileImageUrl: '', broadcasterType: 'affiliate', createdAt: '2021-03-14T18:00:00Z' },
  live: null,
  info: { title: 'Elden Ring : Malenia sans se faire toucher ?', gameName: 'ELDEN RING', tags: ['Français', 'SoulsLike', 'Chill'] },
  vods: [
    { id: 'v5', title: 'Elden Ring : build saignement, on va chercher Malenia', url: '#', thumbnailUrl: thumb('v5'), viewCount: 214, durationSeconds: 4 * 3600 + 12 * 60, createdAt: h(-26) },
    { id: 'v4', title: 'Hades II : run nocturne', url: '#', thumbnailUrl: thumb('v4'), viewCount: 98, durationSeconds: 2 * 3600 + 40 * 60, createdAt: h(-74) },
    { id: 'v3', title: 'Elden Ring : farm des runes et Mohg', url: '#', thumbnailUrl: thumb('v3'), viewCount: 176, durationSeconds: 3 * 3600 + 5 * 60, createdAt: h(-122) },
    { id: 'v2', title: 'Soirée viewers : Lethal Company', url: '#', thumbnailUrl: thumb('v2'), viewCount: 143, durationSeconds: 3 * 3600 + 30 * 60, createdAt: h(-170) },
    { id: 'v1', title: 'Découverte : Blue Prince', url: '#', thumbnailUrl: thumb('v1'), viewCount: 61, durationSeconds: 2 * 3600, createdAt: h(-218) },
  ],
  clips: [
    { id: 'c1', title: 'Le parry le plus propre de ma vie', url: '#', thumbnailUrl: thumb('c1'), viewCount: 512, creatorName: 'm0nkey', duration: 27, createdAt: h(-25) },
    { id: 'c2', title: 'Waterfowl Dance… encore', url: '#', thumbnailUrl: thumb('c2'), viewCount: 301, creatorName: 'lea_gg', duration: 18, createdAt: h(-27) },
    { id: 'c3', title: 'Rage quit (non)', url: '#', thumbnailUrl: thumb('c3'), viewCount: 122, creatorName: 'keywoz', duration: 41, createdAt: h(-120) },
  ],
  schedule: [
    { id: 's1', title: 'Elden Ring : Malenia no hit', start: evening(1, 19), end: evening(1, 23), category: 'ELDEN RING', canceled: false },
    { id: 's2', title: 'Soirée viewers', start: evening(3, 20), end: evening(3, 23), category: 'Just Chatting', canceled: false },
  ],
  sessions: [
    { id: 'x5', startedAt: h(-30), lastSeen: h(-26), title: 'Elden Ring : build saignement', gameName: 'ELDEN RING', peakViewers: 41, avgViewers: 27 },
    { id: 'x4', startedAt: h(-77), lastSeen: h(-74), title: 'Hades II : run nocturne', gameName: 'Hades II', peakViewers: 22, avgViewers: 15 },
    { id: 'x3', startedAt: h(-125), lastSeen: h(-122), title: 'Elden Ring : farm des runes', gameName: 'ELDEN RING', peakViewers: 35, avgViewers: 24 },
  ],
  plans: [
    { id: 'p1', start: evening(2, 18), durationMinutes: 180, title: 'Découpe des meilleurs moments de la semaine', game: 'Just Chatting', notes: 'Préparer les clips avant' },
  ],
  ideas: [
    { id: 'i1', title: 'Tous les boss d’Elden Ring en un live', notes: 'Prévoir 8 h, pauses toutes les 2 h', tags: ['marathon', 'elden ring'], status: 'planned', createdAt: h(-200) },
    { id: 'i2', title: 'Run « build choisi par le chat »', notes: 'Sondage Twitch au début du live', tags: ['viewers'], status: 'idea', createdAt: h(-90) },
    { id: 'i3', title: 'Tier list des souls-like', notes: '', tags: ['chill'], status: 'idea', createdAt: h(-40) },
    { id: 'i4', title: 'Découverte Blue Prince', notes: '', tags: [], status: 'done', createdAt: h(-300) },
  ],
  stats: { streams30d: 11, hours30d: 34.5, views30d: 1420, avgViewers30d: 22, peakViewers30d: 41 },
}
