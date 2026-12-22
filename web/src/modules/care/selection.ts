// Calculs de la page « Mon PC », séparés de l'affichage pour être testés.
import type { CareGroup, CareScan } from '../../core/types'

export function formatSize(bytes: number) {
  const n = (v: number, digits: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits })
  if (bytes >= 1024 ** 3) return `${n(bytes / 1024 ** 3, 1)} Go`
  if (bytes >= 1024 ** 2) return `${n(bytes / 1024 ** 2, 0)} Mo`
  if (bytes <= 0) return '0 Mo'
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`
}

/** Place perdue par un groupe : tous les exemplaires sauf un */
export const wasted = (g: CareGroup) => g.bytes * (g.files.length - 1)

/** Les copies en trop : tout sauf le plus ancien exemplaire (le premier de la liste) */
export const extraCopies = (groups: CareGroup[]) => groups.flatMap((g) => g.files.slice(1).map((f) => f.id))

/** Case bloquée quand c'est le dernier exemplaire non coché : il doit toujours en rester un */
export const isLastCopy = (g: CareGroup, id: string, picked: ReadonlySet<string>) =>
  !picked.has(id) && g.files.every((f) => f.id === id || picked.has(f.id))

/** Total de la sélection. Les identifiants qui ne sont plus dans la recherche sont ignorés. */
export function selected(scan: CareScan, picked: ReadonlySet<string>) {
  const items = [...scan.downloads, ...scan.duplicates.flatMap((g) => g.files)].filter((f) => picked.has(f.id))
  return { ids: items.map((f) => f.id), bytes: items.reduce((sum, f) => sum + f.bytes, 0) }
}
