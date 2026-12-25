// « Personnaliser le menu » est-il ouvert ? Partagé par le menu, les Réglages, l'accueil et la recherche.
import { useSyncExternalStore } from 'react'
import { getPrefs, setPrefs, type Prefs } from '../core/prefs'

/** Réglages d'avant, pour « Annuler ». null : le menu s'affiche normalement. */
let before: Prefs | null = null
const listeners = new Set<() => void>()

function set(next: Prefs | null) {
  before = next
  listeners.forEach((l) => l())
}

export function editMenu() {
  if (before) return
  set(getPrefs())
  setPrefs({ menu: true }) // menu réduit : l'ouvrir pour voir les noms
}

export function closeMenuEditing(keep: boolean) {
  if (!keep && before) {
    const { icons, menuHints, menu, hidden, menuSpace, menuWidth, iconFrames, families, names, moduleIcons, footHidden } = before
    setPrefs({ icons, menuHints, menu, hidden, menuSpace, menuWidth, iconFrames, families, names, moduleIcons, footHidden })
  }
  set(null)
}

export function useMenuEditing(): boolean {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => before !== null)
}
