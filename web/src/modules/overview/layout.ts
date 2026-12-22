// Vue d'ensemble personnalisable : quels widgets afficher, dans quel ordre, et en quelle taille.
// Le choix est gardé dans le navigateur (localStorage) : rien à régler côté agent.
// Logique séparée de l'affichage pour pouvoir la tester (layout.test.ts).

export type WidgetId =
  | 'start' | 'brief' | 'machines' | 'risk' | 'disks' | 'alerts' | 'todo'
  | 'modes' | 'scam' | 'live' | 'gaming' | 'backups' | 'shortcuts'

export type WidgetSize = 'half' | 'full'

export interface WidgetInfo {
  id: WidgetId
  name: string
  /** Une phrase simple, affichée dans le panneau « Personnaliser » */
  hint: string
  size: WidgetSize
  /** Affiché tant que l'utilisateur n'a rien changé */
  byDefault: boolean
}

export const catalog: WidgetInfo[] = [
  { id: 'start', name: 'Par où commencer', hint: 'Les modules de l’outil et ce que tu peux y faire.', size: 'full', byDefault: true },
  { id: 'brief', name: 'Brief du matin', hint: 'Le résumé de ta journée : sécurité, PC, live et jeux.', size: 'full', byDefault: true },
  { id: 'modes', name: 'Modes', hint: 'Jeu, Travail ou Soirée : tes applis s’ouvrent et se ferment en un clic.', size: 'full', byDefault: true },
  { id: 'machines', name: 'Machines', hint: 'Processeur et mémoire de chaque machine, en direct.', size: 'full', byDefault: true },
  { id: 'risk', name: 'Score de risque', hint: 'Le niveau de risque de chaque machine, de 0 à 100.', size: 'half', byDefault: true },
  { id: 'disks', name: 'Espace disque', hint: 'Ce qu’il reste sur chaque disque.', size: 'half', byDefault: true },
  { id: 'alerts', name: 'Alertes récentes', hint: 'Les derniers événements de sécurité.', size: 'half', byDefault: true },
  { id: 'todo', name: 'À traiter', hint: 'Ce qui demande ton attention, tous modules confondus.', size: 'half', byDefault: true },
  { id: 'scam', name: 'C’est une arnaque ?', hint: 'Colle un message ou un lien louche pour savoir s’il est risqué.', size: 'full', byDefault: true },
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

/** Relit un agencement enregistré ; tout ce qui est inconnu ou en double est ignoré. */
export function parseLayout(raw: string | null): Placed[] {
  if (!raw) return defaultLayout()
  try {
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) return defaultLayout()
    const seen = new Set<string>()
    const out: Placed[] = []
    for (const item of data) {
      if (!item || typeof item !== 'object') continue
      const { id, size } = item as { id?: unknown; size?: unknown }
      if (typeof id !== 'string' || !known.has(id) || seen.has(id)) continue
      seen.add(id)
      out.push({ id: id as WidgetId, size: size === 'full' ? 'full' : 'half' })
    }
    return out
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
  } catch {
    /* navigation privée : le choix vaut pour cette visite seulement */
  }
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
