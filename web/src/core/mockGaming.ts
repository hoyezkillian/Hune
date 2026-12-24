// Données fictives de HUNE Gaming (site de démo) : bibliothèque, build Elden Ring, recherche et tuto d'exemple.
import { weekStats } from '../modules/gaming/sessions'
import type { Deal, Deals, Game, GameSession, GamingOverview, SearchResult, Tutorial } from './types'

const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const header = (id: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`
const game = (appId: number, name: string, hours: number, lastH: number | null, installed = true, twoWeeks = 0, typicalMinutes = 0, typicalFrom: Game['typicalFrom'] = 'genre'): Game => ({
  appId, name, installed, sizeBytes: installed ? 40e9 : 0, playtimeMinutes: hours * 60, playtime2WeeksMinutes: twoWeeks * 60,
  lastPlayed: lastH === null ? null : ago(lastH), headerUrl: header(appId),
  typicalMinutes, typicalFrom, notAGame: false,
})

export const eldenBuild = `Build saignement Mid game (+ DLC) et NG+ : le même build, seule l'arme change.
Source : mon guide Steam « Elden Ring guide débutant + build saignements Mid game / NG + »

Arme
- Mid game : Épée courbée de bandit
- NG+ : Écorcheur (Santechair / Eleonora's Poleblade)

Sceau : Sceau de l'ordre d'or (recommandé)
Incantations : Serment doré, Flamme renforce-moi, Vitalité bestiale

Armure
- Masque blanc (bonus d'attaque quand le saignement se déclenche)
- Ramage d'oiseau sépulcral
- Gantelets de Rakshasa
- Jambières de Rakshasa

Fiole : Fiole de salut miraculeux
Avant un boss : Serment doré + Flamme renforce-moi, puis on enchaîne pour déclencher le saignement.`

// Parties de la démo : une en cours, les autres ces derniers jours.
const session = (appId: number, name: string, startH: number, minutes: number, cpu: number, gpu: number, temp: number, live = false): GameSession => ({
  id: `s${appId}-${startH}`, appId, name, start: ago(startH), end: live ? ago(0) : ago(startH - minutes / 60), minutes, live,
  cpuAvg: cpu, cpuMax: Math.min(100, cpu + 22), ramMax: 58, gpuAvg: gpu, gpuMax: Math.min(100, gpu + 6), gpuTempMax: temp,
  fpsAvg: gpu > 80 ? 58.7 : 142.3, fpsLow: gpu > 80 ? 41.2 : 96.5, fpsNow: live ? 59.9 : null,
})
const sessions = [
  session(1245620, 'ELDEN RING', 1.2, 72, 38, 91, 71, true),
  session(1245620, 'ELDEN RING', 20, 134, 41, 93, 73),
  session(1145350, 'Hades II', 46, 48, 22, 54, 62),
  session(1245620, 'ELDEN RING', 70, 95, 40, 92, 72),
  session(1966720, 'Lethal Company', 98, 186, 31, 67, 66),
  session(1145350, 'Hades II', 140, 64, 23, 55, 61),
  session(1245620, 'ELDEN RING', 190, 121, 42, 92, 74),
]

export const gamingOverview: GamingOverview = {
  steam: {
    found: true, path: 'C:\\Program Files (x86)\\Steam',
    users: [{ steamId: '76561198000000001', personaName: 'Keywoz', accountName: 'keywoz', mostRecent: true }],
    steamId: '76561198000000001', profile: null, source: 'local',
  },
  settings: { steamKey: false, steamId: '', youtubeKey: false, aiKind: '', aiBaseUrl: '', aiModel: '', aiKeySet: false, aiReady: true, aiModelUsed: 'qwen2.5:7b',
    ollama: { running: true, models: ['qwen2.5:7b'], model: 'qwen2.5:7b', pulling: '', progress: 0, error: '' },
    claudeCode: { allowed: false, installed: false, loggedIn: false, auth: '' } },
  library: [
    game(1245620, 'ELDEN RING', 186, 20, true, 9, 105, 'sessions'),
    game(1145350, 'Hades II', 54, 70, true, 4, 55, 'sessions'),
    game(1966720, 'Lethal Company', 31, 170, true, 0, 90),
    game(374320, 'DARK SOULS III', 97, 900, true, 0, 90),
    game(814380, 'Sekiro: Shadows Die Twice', 63, 2400, false, 0, 60),
    game(1086940, "Baldur's Gate 3", 142, 3100, false, 0, 90),
    game(367520, 'Hollow Knight', 48, 5200, true, 0, 30),
    game(413150, 'Stardew Valley', 77, null, false, 0, 90),
  ],
  stats: { games: 8, installed: 5, totalHours: 698, hours2Weeks: 13, playedThisYear: 5 },
  goals: [
    { id: 'g1', appId: 1245620, title: 'Battre Malenia sans invocation', targetHours: 0, done: false, doneAt: null, createdAt: ago(300) },
    { id: 'g2', appId: 1245620, title: '200 h sur Elden Ring', targetHours: 200, done: false, doneAt: null, createdAt: ago(800) },
    { id: 'g3', appId: 1145350, title: 'Finir une run en Nuit Totale', targetHours: 0, done: true, doneAt: ago(100), createdAt: ago(600) },
  ],
  notes: [{ id: 'n1', appId: 1245620, kind: 'note', title: 'Build saignement Mid game / NG+', content: eldenBuild, updatedAt: ago(48) }],
  tutorials: [],
  sessions,
  current: sessions[0],
  sessionStats: weekStats(sessions, new Date()),
  fps: { state: 'running', message: '' },
  error: '',
  updatedAt: ago(0),
}

const deal = (appId: number, name: string, percent: number, originalCents: number, hours: number): Deal => ({
  appId, name, headerUrl: header(appId), percent, originalCents, finalCents: Math.round((originalCents * (100 - percent)) / 100), endsAt: ago(-hours),
})
export const demoDeals: Deals = {
  state: 'ok', wishlist: 12, error: '', updatedAt: ago(0),
  items: [
    deal(588650, 'Dead Cells', 60, 2499, 20),
    deal(268910, 'Cuphead', 50, 1999, 70),
    deal(1627720, 'Lies of P', 40, 5999, 70),
  ],
}

// Mes notes vues comme des sources : l'IA les reçoit toutes d'office, en premier (comme l'agent).
const noteSources = (max: number): SearchResult['notes'] =>
  gamingOverview.notes.map((n) => ({ kind: 'note', id: n.id, title: n.title, url: '', author: 'moi', description: n.content.slice(0, max), thumbnail: '', score: 0, views: 0, published: n.updatedAt }))

export function demoSearch(query: string, gameName: string): SearchResult {
  const q = `${gameName} ${query}`.trim()
  return {
    query, game: gameName,
    notes: noteSources(300),
    youtube: [
      { kind: 'youtube', id: 'y1', title: 'Malenia facile : la méthode saignement expliquée', url: '#', author: 'Chaîne souls FR', description: 'Esquives de Waterfowl Dance, placement, build saignement.', thumbnail: '', score: 48200, views: 1_900_000, published: ago(9000) },
      { kind: 'youtube', id: 'y2', title: 'Comment esquiver la Waterfowl Dance à chaque fois', url: '#', author: 'Guide Elden', description: 'Les trois phases de l’attaque et le bon timing de roulade.', thumbnail: '', score: 31000, views: 1_200_000, published: ago(12000) },
      { kind: 'youtube', id: 'y3', title: 'Malenia en 1 minute (Rivers of Blood)', url: '#', author: 'Speed Tarnished', description: 'Corpse Piler + White Mask.', thumbnail: '', score: 12400, views: 640_000, published: ago(15000) },
    ],
    guides: [
      { kind: 'guide', id: 'sg1', title: 'Malenia : guide complet (phases, esquives, builds)', url: '#', author: '', description: 'Toutes les attaques, comment punir, quelles résistances.', thumbnail: '', score: 2140, views: 98000, published: ago(14000) },
      { kind: 'guide', id: 'sg2', title: 'Build saignement de A à Z', url: '#', author: '', description: 'Stats, armes, talismans, ordre des améliorations.', thumbnail: '', score: 1630, views: 74000, published: ago(16000) },
    ],
    links: { youtube: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, guides: 'https://steamcommunity.com/app/1245620/guides/' },
    warnings: ['Démo : résultats d’exemple. Dans l’application, la recherche interroge YouTube et les guides Steam.'],
  }
}

export function demoTutorial(question: string, sources: Tutorial['sources']): Tutorial {
  return {
    id: `demo-${Date.now()}`, appId: 1245620, question, sources: [...noteSources(6000), ...sources.filter((s) => s.kind !== 'note')], model: 'démo', createdAt: new Date().toISOString(),
    content: `## Objectif
${question}, avec ton build saignement [1].

## Prérequis
- **Niveau** : 150 environ, Vigueur 50 au minimum (Malenia frappe vite et fort).
- **Arme** : Épée courbée de bandit en mid game, Écorcheur en NG+ : deux lames rapides qui font monter le saignement en quelques coups [1].
- **Avant le combat** : Masque blanc équipé, Serment doré et Flamme renforce-moi lancés juste avant [1].

## Étapes
1. **Phase 1** : reste au contact et place une ou deux attaques après chacune de ses combos. Elle se soigne à chaque coup qu’elle te met : ne prends pas de risque.
2. **Waterfowl Dance** : dès qu’elle s’envole, cours loin d’elle, puis roule *vers* elle pendant la troisième vague [2][3].
3. **Phase 2** : quand elle éclot, recule pendant l’explosion de la fleur, puis reprends la pression à distance moyenne.

## Erreurs à éviter
- Rouler trop tôt pendant les combos : elle retarde ses coups exprès.
- Utiliser une fiole juste après une esquive ratée : elle enchaîne souvent.

## Sources utilisées
${sources.map((s, i) => `${i + 1}. ${s.title}`).join('\n') || '- aucune'}

*Tuto d’exemple : dans l’application, c’est ton IA qui l’écrit à partir des sources choisies.*`,
  }
}
