import { useSyncExternalStore } from 'react'
import { applyPrefs } from '../core/prefs'

export type Theme = 'dark' | 'light'

// Thème clair/sombre, mémorisé comme sur le portfolio (même clé "theme").
// Partagé entre la barre latérale et la page Réglages : changer l'un met l'autre à jour.
const listeners = new Set<() => void>()
const read = (): Theme => (document.documentElement.dataset.theme as Theme) || 'dark'

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  applyPrefs() // chaque palette a sa version sombre et sa version claire
  try {
    localStorage.setItem('theme', theme)
  } catch {
    /* navigation privée : on ne mémorise pas */
  }
  listeners.forEach((l) => l())
}

export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
    read, // au build du site (site/prerender.ts), sans navigateur
  )
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')]
}
