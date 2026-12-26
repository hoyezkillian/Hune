// La discussion avec l'assistant. Gardée ici, hors de la page : changer de page ne la perd pas, et une
// action lancée ne repart jamais. Rien n'est enregistré : elle s'efface en fermant Hune.
import { useSyncExternalStore } from 'react'
import { chatAi } from '../../core/api'
import type { ChatTurn } from '../../core/types'
import { choices, toPicks, type Pick } from '../search/aiAsk'
import { attempt, type Doable } from '../search/AskPanel'
import type { Ask, LiveJob } from '../search/asks'
import type { Outcome } from '../search/runAsk'
import type { Entry } from '../search/useAbilities'
import { fromHere } from '../voice/place'

export type Item = { id: number } & (
  | { kind: 'me'; text: string }
  | { kind: 'say'; text: string; entries: Entry[]; examples?: boolean; /** question à passer à l'IA si on le demande */ orAi?: string; ai?: boolean; failed?: boolean }
  /** offer : un endroit à ouvrir ; ready : attend un oui */
  | { kind: 'ask'; ask: Ask; state: 'offer' | 'ready' | 'busy' | 'done' | 'cancelled'; outcome?: Outcome }
  /** Avant la première question envoyée à une IA en ligne */
  | { kind: 'consent'; question: string; to: string }
)
type Draft<T = Item> = T extends Item ? Omit<T, 'id'> : never

export type Resolve = (picks: Pick[]) => Entry[]

interface State {
  items: Item[]
  /** La phrase que Hune est en train de lire */
  reading: string | null
  /** L'IA rédige */
  thinking: boolean
  /** Ce qui vient de se passer, le temps d'une petite animation */
  mood: 'happy' | 'sorry' | null
}

const empty: State = { items: [], reading: null, thinking: false, mood: null }
let state = empty
let lastId = 0
/** Change à chaque nouvelle discussion : une réponse en retard n'y entre pas. */
let talk = 0
/** Ce que l'IA a déjà reçu ou écrit, et rien d'autre : jamais une réponse de Hune sur le PC. */
let turns: ChatTurn[] = []
let calm: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

export const useConversation = () => useSyncExternalStore((cb) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}, () => state)

function add(item: Draft): number {
  const id = ++lastId
  set({ items: [...state.items, { ...item, id } as Item] })
  return id
}
const update = (id: number, patch: object) => set({ items: state.items.map((i) => (i.id === id ? ({ ...i, ...patch } as Item) : i)) })

function feel(mood: 'happy' | 'sorry') {
  clearTimeout(calm)
  set({ mood })
  calm = setTimeout(() => set({ mood: null }), 2400)
}

export const now = () => state

export const isBusy = (s: State) => s.reading !== null || s.thinking || s.items.some((i) => i.kind === 'ask' && i.state === 'busy')

/** Une nouvelle phrase. La page la lit (Reader), puis répond avec les fonctions ci-dessous. */
export function tell(text: string) {
  if (isBusy(state) || !text.trim()) return
  add({ kind: 'me', text: text.trim() })
  set({ reading: text.trim(), mood: null })
}

/** Montre ce qui a été dit, sans le lire comme une demande. */
export const quote = (text: string) => { add({ kind: 'me', text: text.trim() }) }

/** Hune a fini de lire. Faux si quelqu'un a déjà répondu (React peut rejouer un effet). */
export function doneReading(): boolean {
  if (state.reading === null) return false
  set({ reading: null })
  return true
}

export const say = (text: string, entries: Entry[] = [], more: { examples?: boolean; orAi?: string } = {}) => { add({ kind: 'say', text, entries, ...more }) }

/** Faire ce qui est demandé : tout de suite si rien ne se ferme ni ne s'efface, sinon après un oui. */
export function propose(asked: Ask) {
  const ask = fromHere(asked)
  if (!ask) return void say('Ça, je le fais depuis la page Assistant de Hune. Ici, je m’occupe de tes applis, du son et de ton live.')
  const id = add({ kind: 'ask', ask, state: ask.job.kind === 'show' ? 'offer' : 'ready' })
  if (ask.job.kind !== 'show' && !ask.confirm) void perform(id, ask.job)
}

/** Le bouton sous un bilan (« Remettre comme avant ») : il ne sert qu'une fois. */
export function follow(id: number, ask: Ask) {
  const item = state.items.find((i) => i.id === id)
  if (item?.kind !== 'ask' || !item.outcome?.next) return
  update(id, { outcome: { ...item.outcome, next: undefined } })
  propose(ask)
}

/** Ce que la personne a déjà changé sur une carte qui attend, pour ne pas le perdre si elle la complète en parlant */
const drafts = new Map<number, Doable>()
export const draft = (id: number, job: Doable) => { drafts.set(id, job) }

/** La préparation de live qui attend un oui, si c'est la dernière carte affichée */
export function openLive(): { id: number; job: LiveJob } | null {
  const item = state.items.findLast((i) => i.kind === 'ask')
  const job = item && (drafts.get(item.id) ?? item.ask.job)
  return item?.state === 'ready' && job?.kind === 'prepare-live' ? { id: item.id, job } : null
}

/** La même carte, complétée : elle redescend sous la dernière phrase. */
export function amend(id: number, ask: Ask) {
  set({ items: state.items.filter((i) => i.id !== id) })
  add({ kind: 'ask', ask, state: 'ready' })
}

export async function perform(id: number, job: Doable) {
  const item = state.items.find((i) => i.id === id)
  if (item?.kind !== 'ask' || item.state !== 'ready') return
  update(id, { state: 'busy' })
  const outcome = await attempt(job)
  if (!state.items.some((i) => i.id === id)) return
  update(id, { state: 'done', outcome })
  feel(outcome.ok ? 'happy' : 'sorry')
}

export const cancel = (id: number) => update(id, { state: 'cancelled' })

// ── L'IA ──

const KEY = 'hune-assistant-ai'
let allowed: string | null = null
try { allowed = localStorage.getItem(KEY) } catch { /* navigation privée */ }

/** Pose la question à l'IA. En ligne, l'accord est demandé une fois, et de nouveau si le service change. */
export function consult(question: string, to: string | null, resolve: Resolve) {
  if (to !== null && allowed !== to) {
    resolver = resolve
    add({ kind: 'consent', question, to })
    return
  }
  void chat(question, resolve)
}

let resolver: Resolve = () => []

export function consent(id: number, yes: boolean) {
  const item = state.items.find((i) => i.id === id)
  if (item?.kind !== 'consent') return
  set({ items: state.items.filter((i) => i.id !== id) })
  if (!yes) return say('D’accord, rien n’est envoyé.')
  allowed = item.to
  try { localStorage.setItem(KEY, item.to) } catch { /* vaut pour cette visite */ }
  void chat(item.question, resolver)
}

async function chat(question: string, resolve: Resolve) {
  if (state.thinking) return
  const mine = talk
  const asked: ChatTurn[] = [...turns, { mine: true, text: question }]
  set({ thinking: true, mood: null })
  try {
    const { text, picks } = await chatAi(asked, choices)
    if (mine !== talk) return
    turns = [...asked, { mine: false, text }]
    add({ kind: 'say', text: text || 'Voilà ce que je te conseille :', entries: resolve(toPicks(picks)), ai: true })
  } catch (e) {
    if (mine !== talk) return
    const lost = e instanceof TypeError // Hune est fermé ; sinon c'est l'IA qui refuse, et son réglage est à un clic
    add({ kind: 'say', text: lost ? 'Hune ne répond pas. Est-il toujours ouvert ?' : (e as Error).message, entries: lost ? [] : resolve([{ command: 'ai-setup' }]), failed: true })
    feel('sorry')
  }
  set({ thinking: false })
}

export function startOver() {
  talk++
  drafts.clear()
  turns = []
  clearTimeout(calm)
  // Une action en cours va jusqu'au bout, sans revenir dans la nouvelle discussion.
  set(empty)
}
