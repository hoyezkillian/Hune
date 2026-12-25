// Rangement du menu de gauche, choisi par chacun : groupes, ordre, noms et icônes.
// Uniquement des calculs, sans affichage ; gardé dans les réglages (core/prefs.ts).

import { asWritten } from '../i18n'

/** Les modules du menu (détails dans core/modules.tsx) */
export const moduleIds = ['tidy', 'care', 'security', 'home', 'modes', 'tools', 'gaming', 'stream', 'editor'] as const
export type ModuleId = (typeof moduleIds)[number]

/** Les icônes au choix (dessins dans core/modules.tsx) */
export const menuIconIds = [
  'archive', 'broom', 'shield', 'server', 'bolt', 'wrench', 'gamepad', 'twitch', 'scissors', 'star', 'heart', 'folder',
  'music', 'camera', 'chat', 'rocket', 'cup', 'briefcase', 'lock', 'disk', 'home', 'moon', 'pencil', 'grid',
] as const
export type MenuIconId = (typeof menuIconIds)[number]

/** Les liens de la barre du haut qu'on peut masquer. « Réglages » reste toujours là. */
export const footIds = ['site', 'setup', 'theme'] as const
export type FootId = (typeof footIds)[number]

export interface Family { id: string; title: string; modules: ModuleId[] }

export const defaultFamilies: Family[] = [
  { id: 'computer', title: 'Ton ordinateur', modules: ['tidy', 'care', 'security', 'home', 'modes', 'tools'] },
  { id: 'media', title: 'Jeux et vidéos', modules: ['gaming', 'stream', 'editor'] },
]

// Un groupe resté à son titre d'origine suit la langue ; un titre choisi ne change jamais.
const originalTitles: Record<string, string[]> = {
  computer: [asWritten('Ton ordinateur'), asWritten('Your computer')],
  media: [asWritten('Jeux et vidéos'), asWritten('Games and videos')],
}
const titleOf = (id: string, title: string) =>
  (originalTitles[id]?.includes(title) && defaultFamilies.find((f) => f.id === id)?.title) || title.slice(0, NAME_MAX)

export const NAME_MAX = 24
export const FAMILIES_MAX = 8

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isModule = (v: unknown): v is ModuleId => moduleIds.includes(v as ModuleId)

/**
 * Relit les groupes enregistrés. Chaque module y est une fois et une seule : un module ajouté par
 * une nouvelle version de Hune rejoint son groupe d'origine, ou le dernier s'il a été supprimé.
 */
export function parseFamilies(data: unknown): Family[] {
  if (!Array.isArray(data)) return defaultFamilies
  const seen = new Set<ModuleId>()
  const ids = new Set<string>()
  const families: Family[] = []
  for (const f of data.slice(0, FAMILIES_MAX)) {
    if (!isObject(f) || typeof f.id !== 'string' || typeof f.title !== 'string' || ids.has(f.id)) continue
    ids.add(f.id)
    const modules = (Array.isArray(f.modules) ? f.modules : []).filter(isModule).filter((m) => !seen.has(m) && seen.add(m))
    families.push({ id: f.id, title: titleOf(f.id, f.title), modules })
  }
  if (families.length === 0) return defaultFamilies
  for (const from of defaultFamilies) {
    from.modules.forEach((m, i) => {
      if (seen.has(m)) return
      seen.add(m)
      const home = families.find((f) => f.id === from.id) ?? families[families.length - 1]
      const before = home.modules.indexOf(from.modules[i - 1])
      home.modules.splice(before < 0 ? home.modules.length : before + 1, 0, m)
    })
  }
  return families
}

/** Noms choisis pour les modules ; un nom vide n'est pas gardé. */
export function parseNames(data: unknown): Partial<Record<ModuleId, string>> {
  if (!isObject(data)) return {}
  return Object.fromEntries(moduleIds.flatMap((id) => {
    const name = data[id]
    return typeof name === 'string' && name.trim() ? [[id, name.slice(0, NAME_MAX)]] : []
  }))
}

export function parseIcons(data: unknown): Partial<Record<ModuleId, MenuIconId>> {
  if (!isObject(data)) return {}
  return Object.fromEntries(moduleIds.flatMap((id) => (menuIconIds.includes(data[id] as MenuIconId) ? [[id, data[id]]] : [])))
}

// ── Déplacer : le menu vu comme une seule liste de lignes, titres de groupes compris ──

export type Row = { family: string } | { module: ModuleId }
/** Repère d'une ligne : « f:computer » ou « m:care » */
export const rowKey = (r: Row) => ('family' in r ? `f:${r.family}` : `m:${r.module}`)
export const toRows = (families: Family[]): Row[] =>
  families.flatMap((f): Row[] => [{ family: f.id }, ...f.modules.map((module) => ({ module }))])

/** Pose un module à la place `index` de la liste des autres lignes (jamais au-dessus du premier titre). */
export function placeModule(families: Family[], id: ModuleId, index: number): Family[] {
  const rows = toRows(families).filter((r) => !('module' in r && r.module === id))
  rows.splice(Math.max(1, Math.min(rows.length, index)), 0, { module: id })
  const next: Family[] = []
  for (const r of rows) {
    if ('family' in r) next.push({ ...families.find((f) => f.id === r.family)!, modules: [] })
    else next[next.length - 1].modules.push(r.module)
  }
  return next
}

/** Pose un groupe entier à la place `index` parmi les autres groupes. */
export function placeFamily(families: Family[], id: string, index: number): Family[] {
  const moved = families.find((f) => f.id === id)
  if (!moved) return families
  const rest = families.filter((f) => f.id !== id)
  rest.splice(Math.max(0, Math.min(rest.length, index)), 0, moved)
  return rest
}

/** Une ligne plus haut (-1) ou plus bas (+1), pour les flèches du clavier. */
export function stepRow(families: Family[], key: string, by: 1 | -1): Family[] {
  const id = key.slice(2)
  if (key.startsWith('f:')) return placeFamily(families, id, families.findIndex((f) => f.id === id) + by)
  return placeModule(families, id as ModuleId, toRows(families).findIndex((r) => rowKey(r) === key) + by)
}

export function addFamily(families: Family[]): Family[] {
  if (families.length >= FAMILIES_MAX) return families
  let n = 1
  while (families.some((f) => f.id === `own-${n}`)) n++
  return [...families, { id: `own-${n}`, title: 'Nouveau groupe', modules: [] }]
}

/** Supprime un groupe ; ses modules rejoignent le groupe d'à côté. Le dernier groupe reste. */
export function removeFamily(families: Family[], id: string): Family[] {
  const at = families.findIndex((f) => f.id === id)
  if (at < 0 || families.length < 2) return families
  const { modules } = families[at]
  const rest = families.filter((f) => f.id !== id)
  const to = Math.max(0, at - 1)
  return rest.map((f, i) => (i !== to ? f : { ...f, modules: at === 0 ? [...modules, ...f.modules] : [...f.modules, ...modules] }))
}
