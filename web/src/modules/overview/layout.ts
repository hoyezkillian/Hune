// Vue d'ensemble personnalisable : quels blocs afficher, dans quel ordre, en quelle taille et avec
// quels réglages (blockOptions.ts).
// Le choix est gardé dans le navigateur (localStorage) : rien à régler côté agent.
// Logique séparée de l'affichage pour pouvoir la tester (layout.test.ts).

import { parseOptions, type AllOptions } from './blockOptions'

export type WidgetId =
  | 'start' | 'brief' | 'machines' | 'risk' | 'disks' | 'alerts' | 'todo'
  | 'tidy' | 'modes' | 'scam' | 'live' | 'gaming' | 'backups' | 'shortcuts' | 'savings'
  | 'clock' | 'note' | 'links' | 'reminders'

/** Colonnes et rangées prises par un bloc. Sur un écran étroit, la largeur se limite à la place. */
export interface Size { w: number; h: number }
export const MAX_W = 5
export const MAX_H = 3

export interface WidgetInfo {
  id: WidgetId
  name: string
  /** Une phrase simple, affichée au survol, dans la barre « Personnaliser » */
  hint: string
  /** Largeur de départ, en colonnes */
  w: number
  /** Affiché tant que l'utilisateur n'a rien changé */
  byDefault: boolean
}

export const catalog: WidgetInfo[] = [
  { id: 'start', name: 'Par où commencer', hint: 'Tout ce que Hune peut faire pour toi.', w: MAX_W, byDefault: true },
  { id: 'brief', name: 'Brief du matin', hint: 'Ta journée en quelques lignes : sécurité, PC, lives et jeux.', w: 2, byDefault: true },
  { id: 'todo', name: 'À traiter', hint: 'Ce qui demande ton attention, tous modules confondus.', w: 1, byDefault: true },
  { id: 'alerts', name: 'Alertes récentes', hint: 'Les derniers événements de sécurité.', w: 1, byDefault: true },
  { id: 'modes', name: 'Modes', hint: 'Jeu, Travail ou Soirée : un clic, et ton PC est prêt.', w: 1, byDefault: true },
  { id: 'tidy', name: 'Tout ranger', hint: 'Ce qui traîne à l’écran, à ranger en un clic.', w: 1, byDefault: true },
  { id: 'risk', name: 'Score de risque', hint: 'Le niveau de risque de chaque machine, de 0 à 100.', w: 1, byDefault: true },
  { id: 'disks', name: 'Espace disque', hint: 'Ce qu’il reste sur chaque disque.', w: 1, byDefault: true },
  { id: 'machines', name: 'Machines', hint: 'Processeur et mémoire de chaque machine, en direct.', w: 2, byDefault: true },
  { id: 'savings', name: 'Tu as économisé', hint: 'Les applis et les onglets que Hune t’évite d’ouvrir.', w: 1, byDefault: true },
  { id: 'scam', name: 'C’est une arnaque ?', hint: 'Un message louche ? Colle-le ici avant de cliquer.', w: 1, byDefault: true },
  { id: 'live', name: 'Stream', hint: 'Ton live en cours ou le prochain prévu.', w: 1, byDefault: false },
  { id: 'gaming', name: 'Semaine de jeu', hint: 'Ton temps de jeu jour par jour.', w: 1, byDefault: false },
  { id: 'backups', name: 'Sauvegardes', hint: 'L’état de tes sauvegardes planifiées.', w: 1, byDefault: false },
  { id: 'shortcuts', name: 'Raccourcis', hint: 'Les actions les plus courantes, en un clic.', w: 1, byDefault: false },
  { id: 'clock', name: 'Horloge', hint: 'L’heure et la date, en grand.', w: 1, byDefault: false },
  { id: 'note', name: 'Pense-bête', hint: 'Une note rapide, gardée sur ce PC.', w: 1, byDefault: false },
  { id: 'reminders', name: 'Rappels', hint: 'Ce que Hune te rappellera, et quand.', w: 1, byDefault: false },
  { id: 'links', name: 'Mes liens', hint: 'Tes sites préférés, ouverts en un clic.', w: 1, byDefault: false },
]

export interface Placed extends Size { id: WidgetId }

export type Space = 'tight' | 'normal' | 'airy'
/** Tout ce que la personne a choisi pour sa page. cols 0 : autant de colonnes que la place le permet. */
export interface Board { widgets: Placed[]; options: AllOptions; space: Space; cols: number }
export const spaces: readonly Space[] = ['tight', 'normal', 'airy']
export const colChoices: readonly number[] = [0, 2, 3, 4, 5]

export const STORAGE_KEY = 'hune-overview-layout'

/** Un bloc à sa taille de départ */
export const freshWidget = (id: WidgetId): Placed => ({ id, w: catalog.find((c) => c.id === id)?.w ?? 1, h: 1 })

export const defaultLayout = (): Placed[] => catalog.filter((w) => w.byDefault).map(({ id }) => freshWidget(id))

export const defaultBoard = (): Board => ({ widgets: defaultLayout(), options: {}, space: 'normal', cols: 0 })

const known = new Set<string>(catalog.map((w) => w.id))

// Avant la vue compacte, ces blocs prenaient toute la largeur sans que personne l'ait choisi.
const SLIMMED: readonly WidgetId[] = ['tidy', 'modes', 'savings', 'scam']
// L'ancien rangement par défaut : jamais touché, il laisse la place au nouveau.
const OLD_DEFAULT = 'start,brief,tidy,modes,savings,machines,risk,disks,alerts,todo,scam'

const whole = (v: unknown, max: number, fallback: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max ? v : fallback

export const writeBoard = (board: Board) => JSON.stringify({ version: 3, ...board })

/** Écrit un simple rangement, sans autre réglage. */
export const writeLayout = (widgets: Placed[]) => writeBoard({ ...defaultBoard(), widgets })

/**
 * Relit la page enregistrée ; tout ce qui est inconnu ou en double est ignoré.
 * Les versions 1 (simple liste) et 2 n'avaient que deux tailles : « half » et « full ».
 */
export function parseBoard(raw: string | null): Board {
  const fallback = defaultBoard()
  if (!raw) return fallback
  try {
    const data = JSON.parse(raw) as Record<string, unknown> | unknown[] | null
    const old = Array.isArray(data)
    const saved = old || !data ? {} : data
    const list = old ? data : saved.widgets
    if (!Array.isArray(list)) return fallback
    const seen = new Set<string>()
    const widgets: Placed[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const { id, size, w, h } = item as Record<string, unknown>
      if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue
      seen.add(id)
      const fresh = freshWidget(id as WidgetId)
      const slim = size === 'half' || (old && SLIMMED.includes(fresh.id))
      const width = size === 'full' && !slim ? Math.max(2, fresh.w) : 1
      widgets.push({ id: fresh.id, w: whole(w, MAX_W, width), h: whole(h, MAX_H, 1) })
    }
    if (old && widgets.map((x) => x.id).join() === OLD_DEFAULT) return fallback
    return {
      widgets,
      options: parseOptions(saved.options, known),
      space: spaces.find((x) => x === saved.space) ?? 'normal',
      cols: colChoices.find((x) => x === saved.cols) ?? 0,
    }
  } catch {
    return fallback
  }
}

export function loadBoard(): Board {
  try {
    return parseBoard(localStorage.getItem(STORAGE_KEY))
  } catch {
    return defaultBoard()
  }
}

export function saveBoard(board: Board) {
  try {
    localStorage.setItem(STORAGE_KEY, writeBoard(board))
  } catch {
    /* navigation privée : le choix vaut pour cette visite seulement */
  }
}

// Rangement proposé par la première question (« Tu fais quoi avec ton PC ? »).
const FROM_PROFILE = 'hune-overview-from-profile'
const CHANGED = 'hune:layout'

/** Pose ce rangement, sauf si la personne a déjà rangé la page elle-même. */
export function applyProfileLayout(layout: Placed[], storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): boolean {
  try {
    const saved = storage.getItem(STORAGE_KEY)
    if (saved !== null && saved !== storage.getItem(FROM_PROFILE) && saved !== writeLayout(defaultLayout())) return false
    const raw = writeLayout(layout)
    storage.setItem(STORAGE_KEY, raw)
    storage.setItem(FROM_PROFILE, raw)
  } catch {
    return false
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED))
  return true
}

/** Enregistre la page et la montre tout de suite, si elle est ouverte (demande à l'Assistant). */
export function postBoard(board: Board) {
  saveBoard(board)
  window.dispatchEvent(new Event(CHANGED))
}

/** Prévient la page déjà ouverte qu'un nouveau rangement vient d'être posé. */
export function onLayoutApplied(cb: () => void) {
  window.addEventListener(CHANGED, cb)
  return () => window.removeEventListener(CHANGED, cb)
}

/** Affiche ou masque un widget (ajouté à la fin, à sa taille par défaut). */
export function toggleWidget(layout: Placed[], id: WidgetId): Placed[] {
  if (layout.some((w) => w.id === id)) return layout.filter((w) => w.id !== id)
  return [...layout, freshWidget(id)]
}

/** Monte (-1) ou descend (+1) un widget d'une place. */
export function moveWidget(layout: Placed[], id: WidgetId, delta: -1 | 1): Placed[] {
  const i = layout.findIndex((w) => w.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= layout.length) return layout
  const next = [...layout]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

const clamp = (v: number, max: number) => Math.max(1, Math.min(max, Math.round(v)))

export function resizeWidget(layout: Placed[], id: WidgetId, { w, h }: Size): Placed[] {
  return layout.map((x) => (x.id === id ? { ...x, w: clamp(w, MAX_W), h: clamp(h, MAX_H) } : x))
}

/** Taille visée quand on tire le coin d'un bloc : son coin haut gauche ne bouge pas (pixels). */
export function pulledSize(width: number, height: number, grid: GridSize): Size {
  return {
    w: clamp((width + grid.gap) / (grid.colWidth + grid.gap), grid.cols),
    h: clamp((height + grid.gap) / (grid.rowHeight + grid.gap), MAX_H),
  }
}

/** Pose un widget à une place précise (l'ajoute s'il était masqué). */
export function placeWidget(layout: Placed[], widget: Placed, index: number): Placed[] {
  const rest = layout.filter((w) => w.id !== widget.id)
  rest.splice(index, 0, widget)
  return rest
}

export interface Slot { id: WidgetId; row: number; col: number; span: number; rows: number }

/** Range les blocs comme la grille CSS « row dense » : chacun prend la première place libre. */
export function packWidgets(layout: Placed[], cols: number): Slot[] {
  const taken: boolean[][] = []
  const line = (row: number) => (taken[row] ??= Array<boolean>(cols).fill(false))
  return layout.map(({ id, w, h: rows }) => {
    const span = Math.min(w, cols)
    for (let row = 0; ; row++) {
      const lines = Array.from({ length: rows }, (_, i) => line(row + i))
      for (let col = 0; col + span <= cols; col++) {
        if (lines.some((cells) => cells.slice(col, col + span).some(Boolean))) continue
        for (const cells of lines) cells.fill(true, col, col + span)
        return { id, row, col, span, rows }
      }
    }
  })
}

/** Mesures de la grille en mode édition, où toutes les rangées ont la même hauteur (en pixels). */
export interface GridSize { cols: number; colWidth: number; rowHeight: number; gap: number }

const gapTo = (v: number, start: number, end: number) => Math.max(start - v, 0, v - end)

/**
 * Où va le bloc tenu par la souris ? On essaie toutes les places et on garde celle où le bloc
 * tomberait le plus près du pointeur (x, y : depuis le coin de la grille). À égalité, le plus petit
 * changement gagne : la page ne clignote pas entre deux rangements équivalents.
 */
export function dropWidget(layout: Placed[], widget: Placed, x: number, y: number, grid: GridSize): Placed[] {
  const current = layout.findIndex((w) => w.id === widget.id)
  const count = layout.length - (current < 0 ? 0 : 1)
  const from = current < 0 ? count : current
  let best = layout
  let bestScore = Infinity
  let bestShift = Infinity
  for (let i = 0; i <= count; i++) {
    const next = placeWidget(layout, widget, i)
    const slot = packWidgets(next, grid.cols)[i]
    const left = slot.col * (grid.colWidth + grid.gap)
    const top = slot.row * (grid.rowHeight + grid.gap)
    const width = slot.span * grid.colWidth + (slot.span - 1) * grid.gap
    const height = slot.rows * grid.rowHeight + (slot.rows - 1) * grid.gap
    // La hauteur compte plus que le côté : le bloc suit d'abord la rangée visée.
    const score = gapTo(x, left, left + width) + 4 * gapTo(y, top, top + height)
    const shift = Math.abs(i - from)
    if (score < bestScore || (score === bestScore && shift < bestShift)) {
      best = next
      bestScore = score
      bestShift = shift
    }
  }
  return best
}
