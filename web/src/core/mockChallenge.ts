// Le défi de la démo : on peut compter, renommer et décorer pour de vrai (rien n'est enregistré).
import type { Challenge, ChallengeGame, ChallengePatch, ChallengePress } from './types'

const game = (id: string, name: string, appId: number, total: number, done = 0): ChallengeGame => ({ id, name, appId, image: '', done, total })

let state: Challenge = {
  title: 'Immortal Run', subtitle: 'Tous les boss, tous les DLC', rule: 'Sans mourir', unit: '',
  games: [game('ds1', 'Dark Souls', 570940, 26, 26), game('ds2', 'Dark Souls II', 335300, 41, 7), game('ds3', 'Dark Souls III', 374320, 25), game('er', 'ELDEN RING', 1245620, 207)],
  current: 'ds2', last: 'Le Poursuivant', attempt: 21, deaths: 0, hide: ['clock'],
  look: { background: '#0b0b0a', opacity: 70, accent: '#d9b45b', serif: true, border: 0, radius: 40 }, elapsedMs: 0, running: false,
}
let since = 0
const listeners = new Set<() => void>()
const update = (next: Partial<Challenge>) => { state = { ...state, ...next }; listeners.forEach((l) => l()) }
const count = (n: number, max = 9999) => Math.min(max, Math.max(0, n))

export const demoChallenge = {
  get state() { return state },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  set: ({ games, ...patch }: ChallengePatch) => {
    const list = games?.map((g) => ({ ...g, done: count(state.games.find((x) => x.id === g.id)?.done ?? 0, g.total || undefined) })) ?? state.games
    const current = patch.current ?? state.current
    update({ ...patch, games: list, current: list.some((g) => g.id === current) ? current : list[0]?.id ?? '' })
  },
  press: (what: ChallengePress, { by = 1, game: id = state.current, name = '' }: { by?: number; game?: string; name?: string } = {}) => {
    if (what === 'boss') update({ games: state.games.map((g) => (g.id === id ? { ...g, done: count(g.done + by, g.total || undefined) } : g)), last: by > 0 ? name : state.last })
    else if (what === 'death') update({ deaths: count(state.deaths + by) })
    else if (what === 'attempt') update({ attempt: state.attempt + 1, deaths: 0, last: '', elapsedMs: 0, running: false, current: state.games[0]?.id ?? '', games: state.games.map((g) => ({ ...g, done: 0 })) })
    else if (what === 'clock-reset') update({ elapsedMs: 0, running: false })
    else {
      if (!state.running) since = Date.now()
      update({ running: !state.running, elapsedMs: state.running ? state.elapsedMs + Date.now() - since : state.elapsedMs })
    }
  },
}
