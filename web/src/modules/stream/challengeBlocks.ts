// Les blocs du défi : ce qu'on peut ajouter, les modèles de départ, et leur place. Sans React, testé.
import type { Challenge, ChallengeBlock, ChallengeBlockKind, ChallengeCounter, ObsRect } from '../../core/types'

export const newId = () => crypto.randomUUID()
export const block = (kind: ChallengeBlockKind, more: Partial<ChallengeBlock> = {}): ChallengeBlock =>
  ({ id: newId(), kind, text: '', counter: '', versus: '', size: 100, color: '', align: '', plate: false, hidden: false, image: '', ratio: 0, at: null, ...more })

export const kindNames: Record<ChallengeBlockKind, string> = {
  title: 'Titre', text: 'Texte', game: 'Nom du jeu', cover: 'Image du jeu', boss: 'Boss du jeu en cours', total: 'Total des boss', done: 'Jeux terminés', last: 'Dernier battu', games: 'Liste des jeux',
  bar: 'Barre d’avancée', attempt: 'Tentative', counter: 'Compteur', versus: 'Score', ratio: 'Pourcentage de victoires', clock: 'Chrono', hour: 'Heure', image: 'Image ou logo',
}

/** Ce qu'on ajoute d'un clic. Les compteurs et les images ont leurs propres boutons. */
export const addable: { title: string; kinds: ChallengeBlockKind[] }[] = [
  { title: 'Textes', kinds: ['title', 'text'] },
  { title: 'Jeu', kinds: ['game', 'cover', 'boss', 'last', 'total', 'games', 'done'] },
  { title: 'Avancée', kinds: ['attempt', 'versus', 'ratio', 'bar', 'clock', 'hour'] },
]
export const needsGames = new Set<ChallengeBlockKind>(['cover', 'boss', 'total', 'games', 'done', 'last'])

const counter = (id: string, name: string, more: Partial<ChallengeCounter> = {}): ChallengeCounter => ({ id, name, value: 0, goal: 0, keep: false, ...more })
/** Compteurs tout prêts : les phrases et les raccourcis les connaissent par leur identifiant. */
export const readyCounters = (): ChallengeCounter[] => [
  counter('death', 'Morts'), counter('win', 'Victoires', { keep: true }), counter('loss', 'Défaites', { keep: true }), counter('kill', 'Éliminations'), counter('try', 'Essais'),
]
export const namedCounter = (name: string): ChallengeCounter => counter(newId(), name)

/** Les compteurs dont un bloc a besoin, ajoutés sans toucher à ceux qui existent. */
export const withCounters = (now: ChallengeCounter[], wanted: ChallengeCounter[]) => [...now, ...wanted.filter((w) => !now.some((c) => c.id === w.id))]

export interface Template { id: string; label: string; hint: string; make: () => { blocks: ChallengeBlock[]; counters: ChallengeCounter[] } }
const ready = (...ids: string[]) => readyCounters().filter((c) => ids.includes(c.id))
export const templates: Template[] = [
  { id: 'simple', label: 'Juste un défi', hint: 'Un titre et une phrase, puis ce que tu veux', make: () => ({ blocks: [block('title'), block('text', { text: 'Sans mourir', color: 'accent' })], counters: [] }) },
  { id: 'boss', label: 'Boss sans mourir', hint: 'Jeux, boss battus, tentative et morts', make: () => ({ blocks: [block('title'), block('text', { text: 'Tous les boss, sans mourir', size: 80 }), block('game'), block('attempt'), block('last'), block('total'), block('counter', { counter: 'death' }), block('games')], counters: ready('death') }) },
  { id: 'versus', label: 'Victoires et défaites', hint: 'Pour les parties classées', make: () => ({ blocks: [block('title'), block('game'), block('counter', { counter: 'win' }), block('counter', { counter: 'loss' }), block('ratio', { counter: 'win', versus: 'loss', color: 'accent' })], counters: ready('win', 'loss') }) },
  { id: 'deaths', label: 'Compteur de morts', hint: 'Un seul gros nombre', make: () => ({ blocks: [block('counter', { counter: 'death', size: 180 }), block('game', { size: 80 })], counters: ready('death') }) },
  { id: 'speed', label: 'Speedrun', hint: 'Chrono, tentative et jeu', make: () => ({ blocks: [block('game'), block('clock', { size: 170, color: 'accent' }), block('attempt')], counters: [] }) },
  { id: 'goal', label: 'Objectif du live', hint: 'Une barre qui se remplit', make: () => ({ blocks: [block('title', { text: 'Objectif du live' }), block('bar', { counter: 'goal' })], counters: [counter('goal', 'Objectif', { goal: 10 })] }) },
]

/** Un modèle garde ton titre, tes jeux et la valeur de tes compteurs. */
export function applyTemplate(c: Challenge, t: Template) {
  const made = t.make(), title = c.blocks.find((b) => b.kind === 'title')?.text
  return { blocks: made.blocks.map((b) => (b.kind === 'title' && title ? { ...b, text: title } : b)), counters: withCounters(c.counters, made.counters), look: { ...c.look, free: false } }
}

const round = (n: number) => Math.round(n * 1e4) / 1e4
const overlap = (a: ObsRect, b: ObsRect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
export const inside = (r: ObsRect): ObsRect => {
  const w = Math.min(1, Math.max(0.03, r.w)), h = Math.min(1, Math.max(0.03, r.h))
  return { x: round(Math.min(1 - w, Math.max(0, r.x))), y: round(Math.min(1 - h, Math.max(0, r.y))), w: round(w), h: round(h) }
}

/** Une place libre pour un nouveau bloc posé à la main, sinon le milieu. */
export function freeSpot(blocks: ChallengeBlock[], w = 0.34, h = 0.2): ObsRect {
  const taken = blocks.filter((b) => !b.hidden && b.at).map((b) => b.at as ObsRect)
  for (const size of [1, 0.7, 0.5]) {
    for (let y = 0.03; y + h * size <= 0.98; y += 0.05) for (let x = 0.03; x + w * size <= 0.98; x += 0.05) {
      const at = inside({ x, y, w: w * size, h: h * size })
      if (!taken.some((t) => overlap(t, at))) return at
    }
  }
  return inside({ x: (1 - w) / 2, y: (1 - h) / 2, w, h })
}

/** Passer à la main : chaque bloc garde la place où Hune l'avait rangé, donc rien ne bouge à l'écran. */
export const freeze = (blocks: ChallengeBlock[], boxes: Record<string, ObsRect>): ChallengeBlock[] =>
  blocks.map((b) => ({ ...b, at: boxes[b.id] ? inside(boxes[b.id]) : b.at ?? freeSpot(blocks) }))

/** Glisser : le milieu attire, pour aligner sans compter. */
export function slide(r: ObsRect, dx: number, dy: number): ObsRect {
  const at = inside({ ...r, x: r.x + dx, y: r.y + dy })
  if (Math.abs(at.x + at.w / 2 - 0.5) < 0.015) at.x = round(0.5 - at.w / 2)
  if (Math.abs(at.y + at.h / 2 - 0.5) < 0.015) at.y = round(0.5 - at.h / 2)
  return at
}

/** Tirer le coin en bas à droite */
export const stretchBox = (r: ObsRect, dx: number, dy: number): ObsRect => {
  const w = Math.min(1 - r.x, Math.max(0.05, r.w + dx)), h = Math.min(1 - r.y, Math.max(0.05, r.h + dy))
  return { ...r, w: round(w), h: round(h) }
}

/** Le cadre dans OBS prend la forme de l'image importée, sans sortir de l'écran. canvas : largeur / hauteur de l'écran. */
export function fitPicture(r: ObsRect, ratio: number, canvas: number): ObsRect {
  const w = Math.min(r.w, (0.96 * ratio) / canvas), h = (w * canvas) / ratio
  return inside({ x: r.x, y: Math.min(r.y, 1 - h), w, h })
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/s\b/g, '')
const aliases: [string, RegExp][] = [['death', /^(?:mort|death|dead)$/], ['win', /^(?:victoire|win|gagne)$/], ['loss', /^(?:defaite|loss|losse|lo|perdu)$/], ['kill', /^(?:elimination|kill)$/], ['try', /^(?:essai|try|trie)$/]]
/** L'identifiant d'un compteur tout prêt, dit avec un mot de tous les jours ; '' sinon. */
export const readyId = (word: string) => aliases.find(([, re]) => re.test(plain(word)))?.[0] ?? ''
/** Le compteur dont on parle : par son nom d'abord, puis par son mot de tous les jours. */
export const findCounter = (list: ChallengeCounter[], word: string) =>
  list.find((c) => plain(c.name) === plain(word)) ?? list.find((c) => c.id === readyId(word)) ?? list.find((c) => readyId(word) && readyId(c.name) === readyId(word))
