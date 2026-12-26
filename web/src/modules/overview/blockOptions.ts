// Réglages d'un bloc de la vue d'ensemble : nom, couleur, et ce qu'il montre.
// Une seule liste décrit ce que chaque bloc accepte ; la fenêtre de réglage (BlockSettings.tsx)
// la dessine, et le bloc la lit par useBlock() (blockContext.ts).
import type { WidgetId } from './layout'

export type Tint = 'blue' | 'violet' | 'pink' | 'sand'

export interface BlockOptions {
  /** Nom choisi, à la place de celui de Hune */
  title?: string
  tint?: Tint
  /** Nombre de lignes ; absent : selon la hauteur du bloc */
  count?: number
  /** Éléments masqués (machines, disques, sujets…) */
  hide?: string[]
  /** Parties qui ne sont pas dans leur état de départ (allumées ou éteintes) */
  flip?: string[]
}
export type AllOptions = Partial<Record<WidgetId, BlockOptions>>

export interface Part { id: string; label: string; on: boolean }
export interface BlockRules {
  /** Peut être renommé, et son titre masqué */
  title?: boolean
  /** Montre une liste dont on choisit la longueur */
  count?: boolean
  parts?: readonly Part[]
  /** Éléments à cocher un par un : le titre de cette liste */
  pick?: string
}

export const TITLE_MAX = 40
export const tints: readonly { value: Tint; text: string }[] = [
  { value: 'blue', text: 'Bleu' },
  { value: 'violet', text: 'Violet' },
  { value: 'pink', text: 'Rose' },
  { value: 'sand', text: 'Sable' },
]
/** 99 : tout */
export const countChoices: readonly number[] = [3, 5, 8, 99]

export const blockRules: Record<WidgetId, BlockRules> = {
  start: { parts: [{ id: 'hints', label: 'Les explications sous les noms', on: true }] },
  brief: { title: true, parts: [{ id: 'details', label: 'Le résumé entier (sinon, une phrase)', on: true }] },
  todo: { title: true, count: true, pick: 'Sujets à montrer', parts: [{ id: 'where', label: 'La machine ou le module concerné', on: true }] },
  alerts: { title: true, count: true, parts: [{ id: 'urgent', label: 'Seulement les alertes urgentes', on: false }] },
  modes: { title: true, pick: 'Modes à montrer' },
  tidy: { title: true },
  risk: { title: true, pick: 'Machines à montrer', parts: [{ id: 'reason', label: 'La raison du score', on: true }] },
  disks: {
    title: true, pick: 'Disques à montrer',
    parts: [{ id: 'fullest', label: 'Les plus remplis en premier', on: false }, { id: 'machine', label: 'Le nom de la machine', on: true }],
  },
  machines: {
    pick: 'Machines à montrer',
    parts: [{ id: 'cpu', label: 'Le processeur', on: true }, { id: 'graph', label: 'La courbe du processeur', on: true }, { id: 'ram', label: 'La mémoire', on: true }],
  },
  savings: { title: true, parts: [{ id: 'week', label: 'Le détail jour par jour', on: true }, { id: 'closed', label: 'Ce que Hune a fermé', on: true }] },
  scam: { title: true, parts: [{ id: 'examples', label: 'Les exemples à essayer', on: true }] },
  live: { title: true, parts: [{ id: 'stats', label: 'Les chiffres des 30 derniers jours', on: true }] },
  gaming: { title: true, parts: [{ id: 'chart', label: 'Le temps de jeu jour par jour', on: true }] },
  backups: { title: true, parts: [{ id: 'failed', label: 'Seulement celles en échec', on: false }] },
  shortcuts: { title: true, pick: 'Raccourcis à montrer' },
  clock: { title: true, parts: [{ id: 'date', label: 'La date', on: true }, { id: 'seconds', label: 'Les secondes', on: false }] },
  note: { title: true },
  reminders: { title: true, count: true },
  links: { title: true, parts: [{ id: 'address', label: 'L’adresse sous le nom', on: true }] },
}

/** Le titre d'un bloc se masque comme le reste. */
export const HEAD = 'head'

/** Cette partie est-elle affichée ? */
export function shows(id: WidgetId, o: BlockOptions | undefined, part: string): boolean {
  const start = blockRules[id].parts?.find((p) => p.id === part)?.on ?? true
  return start !== (o?.flip?.includes(part) ?? false)
}

/** Ajoute ou retire une valeur d'une liste ; une liste vide n'est pas gardée. */
export function flipIn(list: string[] | undefined, value: string): string[] | undefined {
  const next = list?.includes(value) ? list.filter((x) => x !== value) : [...(list ?? []), value]
  return next.length ? next : undefined
}

const strings = (v: unknown) => {
  const list = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length <= 200).slice(0, 100) : []
  return list.length ? list : undefined
}

/** Relit des réglages enregistrés : ce qui n'est pas valable est oublié, le reste est gardé. */
export function parseOptions(raw: unknown, known: ReadonlySet<string>): AllOptions {
  const out: AllOptions = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, value] of Object.entries(raw)) {
    if (!known.has(id) || !value || typeof value !== 'object') continue
    const v = value as Record<string, unknown>
    const o: BlockOptions = {
      title: typeof v.title === 'string' && v.title.trim() ? v.title.slice(0, TITLE_MAX) : undefined,
      tint: tints.find((t) => t.value === v.tint)?.value,
      count: countChoices.find((n) => n === v.count),
      hide: strings(v.hide),
      flip: strings(v.flip),
    }
    const kept = Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined))
    if (Object.keys(kept).length) out[id as WidgetId] = kept
  }
  return out
}
