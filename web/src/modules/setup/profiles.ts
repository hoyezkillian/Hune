// « Tu fais quoi avec ton PC ? » : chaque réponse règle le menu, les couleurs proposées et la
// vue d'ensemble. Rien n'est supprimé : tout se change ensuite dans les Réglages.
import { moduleIds, type ModuleId } from '../../core/prefs'
import type { PaletteId } from '../../core/palettes'
import { catalog, type Placed, type WidgetId } from '../overview/layout'

export const profileIds = ['games', 'stream', 'work', 'all'] as const
export type ProfileId = (typeof profileIds)[number]

export interface Profile {
  id: ProfileId
  label: string
  /** Ce que la personne y gagne, en quelques mots */
  sub: string
  /** Modules gardés dans le menu */
  modules: readonly ModuleId[]
  /** Couleurs proposées ; « hune » = noir et blanc */
  palette: PaletteId
  /** Blocs de la vue d'ensemble, du premier au dernier */
  widgets: readonly WidgetId[]
}

export const profiles: readonly Profile[] = [
  {
    id: 'games', label: 'Je joue', sub: 'Des parties fluides et le bon jeu pour ce soir',
    modules: ['tidy', 'care', 'security', 'modes', 'tools', 'gaming'], palette: 'amethyst',
    widgets: ['start', 'modes', 'gaming', 'disks', 'tidy', 'machines', 'todo', 'risk', 'scam', 'savings'],
  },
  {
    id: 'stream', label: 'Je stream', sub: 'Ton live, ton chat et tes clips au même endroit',
    modules: ['tidy', 'care', 'security', 'modes', 'tools', 'gaming', 'stream', 'editor'], palette: 'dusk',
    widgets: ['start', 'brief', 'live', 'todo', 'modes', 'machines', 'tidy', 'gaming', 'disks', 'scam', 'savings'],
  },
  {
    id: 'work', label: 'Je travaille', sub: 'Un PC rangé, des fichiers prêts et à l’abri',
    modules: ['tidy', 'care', 'security', 'home', 'modes', 'tools'], palette: 'ocean',
    widgets: ['start', 'brief', 'tidy', 'modes', 'backups', 'disks', 'todo', 'risk', 'scam', 'savings'],
  },
  {
    id: 'all', label: 'Un peu de tout', sub: 'Tout Hune, sans rien masquer',
    modules: moduleIds, palette: 'hune',
    widgets: catalog.filter((w) => w.byDefault).map((w) => w.id),
  },
]

export const profileOf = (id: ProfileId): Profile => profiles.find((p) => p.id === id) ?? profiles[3]

/** Les modules à masquer pour ce choix */
export const hiddenFor = (p: Profile): ModuleId[] => moduleIds.filter((id) => !p.modules.includes(id))

export const layoutFor = (p: Profile): Placed[] =>
  p.widgets.map((id) => ({ id, size: catalog.find((w) => w.id === id)?.size ?? 'full' }))

// ── Réponse gardée dans le navigateur ──
const KEY = 'hune-profile'

export function savedProfile(storage: Pick<Storage, 'getItem'> = localStorage): ProfileId | null {
  try {
    const raw = storage.getItem(KEY)
    return profileIds.find((id) => id === raw) ?? null
  } catch {
    return null
  }
}

export function saveProfile(id: ProfileId, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(KEY, id)
  } catch {
    /* navigation privée : vaut pour cette visite */
  }
}
