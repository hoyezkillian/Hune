// Le défi de la démo : on peut compter, composer et décorer pour de vrai (rien n'est enregistré).
import type { Challenge, ChallengeBlock, ChallengeBlockKind, ChallengeGame, ChallengePatch } from './types'

const game = (id: string, name: string, appId: number, total: number, done = 0): ChallengeGame => ({ id, name, appId, image: '', done, total })
const block = (kind: ChallengeBlockKind, more: Partial<ChallengeBlock> = {}): ChallengeBlock =>
  ({ id: `d-${kind}-${more.counter ?? more.size ?? ''}`, kind, text: '', counter: '', versus: '', size: 100, color: '', align: '', plate: false, hidden: false, image: '', ratio: 0, at: null, ...more })

let state: Challenge = {
  blocks: [block('title', { text: 'Immortal Run' }), block('text', { text: 'Tous les boss, tous les DLC', size: 80 }), block('game', { text: 'Sans mourir' }), block('attempt'), block('last'), block('total'), block('counter', { counter: 'death' }), block('games')],
  counters: [{ id: 'death', name: 'Morts', value: 0, goal: 0, keep: false }], unit: '',
  games: [game('ds1', 'Dark Souls', 570940, 26, 26), game('ds2', 'Dark Souls II', 335300, 41, 7), game('ds3', 'Dark Souls III', 374320, 25), game('er', 'ELDEN RING', 1245620, 207)],
  current: 'ds2', last: 'Le Poursuivant', attempt: 21, picture: { id: '', ratio: 0 }, playing: '',
  look: { background: '#0b0b0a', opacity: 70, accent: '#d9b45b', font: 'serif', border: 0, radius: 40, free: false }, elapsedMs: 0, running: false,
}
let since = 0
let image = ''
const listeners = new Set<() => void>()
const update = (next: Partial<Challenge>) => { state = { ...state, ...next }; listeners.forEach((l) => l()) }
const count = (n: number, max = 9999) => Math.min(max, Math.max(0, n))

export const demoChallenge = {
  get state() { return state },
  get image() { return image },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  set: ({ games, counters, ...patch }: ChallengePatch) => {
    const list = games?.map((g) => ({ ...g, done: count(state.games.find((x) => x.id === g.id)?.done ?? 0, g.total || undefined) })) ?? state.games
    const current = patch.current ?? state.current
    update({
      ...patch, games: list, current: list.some((g) => g.id === current) ? current : list[0]?.id ?? '',
      counters: counters?.map((c) => ({ ...c, value: state.counters.find((x) => x.id === c.id)?.value ?? 0 })) ?? state.counters,
    })
  },
  picture: (next: string, ratio: number) => { image = next; update({ picture: { id: next ? `demo-${next.length}` : '', ratio } }) },
  press: (what: string, { by = 1, game: id = state.current, name = '' }: { by?: number; game?: string; name?: string } = {}) => {
    if (what === 'boss') update({ games: state.games.map((g) => (g.id === id ? { ...g, done: count(g.done + by, g.total || undefined) } : g)), last: by > 0 ? name : state.last })
    else if (what === 'attempt') update({ attempt: state.attempt + 1, last: '', elapsedMs: 0, running: false, current: state.games[0]?.id ?? '', games: state.games.map((g) => ({ ...g, done: 0 })), counters: state.counters.map((c) => (c.keep ? c : { ...c, value: 0 })) })
    else if (what === 'attempt-fix') update({ attempt: Math.max(1, state.attempt + by) })
    else if (what === 'clock-reset') update({ elapsedMs: 0, running: false })
    else if (what === 'clock') {
      if (!state.running) since = Date.now()
      update({ running: !state.running, elapsedMs: state.running ? state.elapsedMs + Date.now() - since : state.elapsedMs })
    } else if (!state.counters.some((c) => c.id === what)) throw new Error('Ce compteur n’est pas dans ton défi : ajoute-le dans Studio, Scènes OBS.')
    else update({ counters: state.counters.map((c) => (c.id === what ? { ...c, value: count(c.value + by) } : c)) })
  },
}
