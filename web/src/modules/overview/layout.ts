// Vue d'ensemble personnalisable : quels widgets afficher, dans quel ordre, et en quelle taille.
// Le choix est gardé dans le navigateur (localStorage) : rien à régler côté agent.
// Logique séparée de l'affichage pour pouvoir la tester (layout.test.ts).

export type WidgetId =
  | 'start' | 'brief' | 'machines' | 'risk' | 'disks' | 'alerts' | 'todo'
  | 'tidy' | 'modes' | 'scam' | 'live' | 'gaming' | 'backups' | 'shortcuts' | 'savings'

export type WidgetSize = 'half' | 'full'

export interface WidgetInfo {
  id: WidgetId
  name: string
  /** Une phrase simple, affichée au survol, dans la barre « Personnaliser » */
  hint: string
  size: WidgetSize
  /** Affiché tant que l'utilisateur n'a rien changé */
  byDefault: boolean
}

export const catalog: WidgetInfo[] = [
  { id: 'start', name: 'Par où commencer', hint: 'Tout ce que Hune peut faire pour toi.', size: 'full', byDefault: true },
  { id: 'brief', name: 'Brief du matin', hint: 'Ta journée en quelques lignes : sécurité, PC, lives et jeux.', size: 'full', byDefault: true },
  { id: 'todo', name: 'À traiter', hint: 'Ce qui demande ton attention, tous modules confondus.', size: 'half', byDefault: true },
  { id: 'alerts', name: 'Alertes récentes', hint: 'Les derniers événements de sécurité.', size: 'half', byDefault: true },
  { id: 'modes', name: 'Modes', hint: 'Jeu, Travail ou Soirée : un clic, et ton PC est prêt.', size: 'half', byDefault: true },
  { id: 'tidy', name: 'Tout ranger', hint: 'Ce qui traîne à l’écran, à ranger en un clic.', size: 'half', byDefault: true },
  { id: 'risk', name: 'Score de risque', hint: 'Le niveau de risque de chaque machine, de 0 à 100.', size: 'half', byDefault: true },
  { id: 'disks', name: 'Espace disque', hint: 'Ce qu’il reste sur chaque disque.', size: 'half', byDefault: true },
  { id: 'machines', name: 'Machines', hint: 'Processeur et mémoire de chaque machine, en direct.', size: 'full', byDefault: true },
  { id: 'savings', name: 'Tu as économisé', hint: 'Les applis et les onglets que Hune t’évite d’ouvrir.', size: 'half', byDefault: true },
  { id: 'scam', name: 'C’est une arnaque ?', hint: 'Un message louche ? Colle-le ici avant de cliquer.', size: 'half', byDefault: true },
  { id: 'live', name: 'Stream', hint: 'Ton live en cours ou le prochain prévu.', size: 'half', byDefault: false },
  { id: 'gaming', name: 'Semaine de jeu', hint: 'Ton temps de jeu jour par jour.', size: 'half', byDefault: false },
  { id: 'backups', name: 'Sauvegardes', hint: 'L’état de tes sauvegardes planifiées.', size: 'half', byDefault: false },
  { id: 'shortcuts', name: 'Raccourcis', hint: 'Les actions les plus courantes, en un clic.', size: 'half', byDefault: false },
]

export interface Placed { id: WidgetId; size: WidgetSize }

export const STORAGE_KEY = 'hune-overview-layout'

export const defaultLayout = (): Placed[] =>
  catalog.filter((w) => w.byDefault).map(({ id, size }) => ({ id, size }))

const known = new Set<string>(catalog.map((w) => w.id))

// Avant la vue compacte, ces blocs prenaient toute la largeur sans que personne l'ait choisi.
const SLIMMED: readonly WidgetId[] = ['tidy', 'modes', 'savings', 'scam']
// L'ancien rangement par défaut : jamais touché, il laisse la place au nouveau.
const OLD_DEFAULT = 'start,brief,tidy,modes,savings,machines,risk,disks,alerts,todo,scam'

/** Écrit un agencement. La version dit que les tailles sont celles de la vue compacte. */
export const writeLayout = (widgets: Placed[]) => JSON.stringify({ version: 2, widgets })

/** Relit un agencement enregistré ; tout ce qui est inconnu ou en double est ignoré. */
export function parseLayout(raw: string | null): Placed[] {
  if (!raw) return defaultLayout()
  try {
    const data: unknown = JSON.parse(raw)
    const old = Array.isArray(data)
    const list: unknown = old ? data : (data as { widgets?: unknown } | null)?.widgets
    if (!Array.isArray(list)) return defaultLayout()
    const seen = new Set<string>()
    const out: Placed[] = []
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const { id, size } = item as { id?: unknown; size?: unknown }
      if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue
      seen.add(id)
      const slim = old && SLIMMED.includes(id as WidgetId)
      out.push({ id: id as WidgetId, size: size === 'full' && !slim ? 'full' : 'half' })
    }
    return old && out.map((w) => w.id).join() === OLD_DEFAULT ? defaultLayout() : out
  } catch {
    return defaultLayout()
  }
}

export function loadLayout(): Placed[] {
  try {
    return parseLayout(localStorage.getItem(STORAGE_KEY))
  } catch {
    return defaultLayout()
  }
}

export function saveLayout(layout: Placed[]) {
  try {
    localStorage.setItem(STORAGE_KEY, writeLayout(layout))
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

/** Prévient la page déjà ouverte qu'un nouveau rangement vient d'être posé. */
export function onLayoutApplied(cb: () => void) {
  window.addEventListener(CHANGED, cb)
  return () => window.removeEventListener(CHANGED, cb)
}

/** Affiche ou masque un widget (ajouté à la fin, à sa taille par défaut). */
export function toggleWidget(layout: Placed[], id: WidgetId): Placed[] {
  if (layout.some((w) => w.id === id)) return layout.filter((w) => w.id !== id)
  const info = catalog.find((w) => w.id === id)
  return info ? [...layout, { id, size: info.size }] : layout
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

export function resizeWidget(layout: Placed[], id: WidgetId, size: WidgetSize): Placed[] {
  return layout.map((w) => (w.id === id ? { ...w, size } : w))
}

/** Pose un widget à une place précise (l'ajoute s'il était masqué). */
export function placeWidget(layout: Placed[], widget: Placed, index: number): Placed[] {
  const rest = layout.filter((w) => w.id !== widget.id)
  rest.splice(index, 0, widget)
  return rest
}

export interface Slot { id: WidgetId; row: number; col: number; span: number }

/** Colonnes prises : un bloc large en prend deux, le guide toute la rangée (mêmes règles dans index.css). */
const spanOf = ({ id, size }: Placed, cols: number) => (size === 'half' ? 1 : id === 'start' ? cols : Math.min(2, cols))

/** Range les blocs comme la grille CSS « row dense » : chacun prend la première place libre. */
export function packWidgets(layout: Placed[], cols: number): Slot[] {
  const taken: boolean[][] = []
  return layout.map((widget) => {
    const { id } = widget
    const span = spanOf(widget, cols)
    for (let row = 0; ; row++) {
      const cells = (taken[row] ??= Array<boolean>(cols).fill(false))
      for (let col = 0; col + span <= cols; col++) {
        if (cells.slice(col, col + span).some(Boolean)) continue
        cells.fill(true, col, col + span)
        return { id, row, col, span }
      }
    }
  })
}

/** Mesures de la grille en mode édition, où tous les blocs ont la même hauteur (en pixels). */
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
    // La hauteur compte plus que le côté : le bloc suit d'abord la rangée visée.
    const score = gapTo(x, left, left + width) + 4 * gapTo(y, top, top + grid.rowHeight)
    const shift = Math.abs(i - from)
    if (score < bestScore || (score === bestScore && shift < bestShift)) {
      best = next
      bestScore = score
      bestShift = shift
    }
  }
  return best
}
