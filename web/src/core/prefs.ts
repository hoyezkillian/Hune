// Réglages d'affichage (page Réglages) : gardés dans le navigateur et appliqués en attributs
// sur <html> (data-icons, data-text…), que index.css lit. Rien ne part vers l'agent.
import { useSyncExternalStore } from 'react'
import { paint } from './paint'
import { defaultTint, paletteIds, type Glow, type PaletteId, type Tint } from './palettes'

export type IconSize = 20 | 16 | 12

/** Les modules qu'on peut retirer du menu (détails dans core/modules.tsx) */
export const moduleIds = ['tidy', 'care', 'security', 'home', 'modes', 'tools', 'gaming', 'stream', 'editor'] as const
export type ModuleId = (typeof moduleIds)[number]

export interface Prefs {
  /** Couleurs de Hune : « hune » (noir et blanc), un thème à dégradé, ou « custom » */
  palette: PaletteId
  /** Les deux couleurs choisies à la main, pour « custom » */
  tint: Tint
  /** Force du dégradé */
  glow: Glow
  /** Taille des icônes du menu, en pixels */
  icons: IconSize
  /** Taille du texte, dans les pages et dans le menu */
  text: 'small' | 'normal' | 'large'
  /** Ligne d'explication sous chaque module du menu */
  menuHints: boolean
  /** Animations : LED qui clignotent, transitions */
  motion: boolean
  /** Décors ASCII en haut des pages */
  ascii: boolean
  /** Menu de gauche en entier ; sinon une bande étroite avec les icônes seules */
  menu: boolean
  /** Modules retirés du menu ; leurs pages restent accessibles par la recherche */
  hidden: ModuleId[]
}

export const defaultPrefs: Prefs = { palette: 'hune', tint: defaultTint, glow: 'normal', icons: 20, text: 'normal', menuHints: true, motion: true, ascii: true, menu: true, hidden: [] }

const KEY = 'hune-prefs'

/** Relit les réglages enregistrés ; une valeur inconnue reprend sa valeur par défaut. */
export function parsePrefs(raw: string | null): Prefs {
  let data: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>
  } catch {
    /* illisible : valeurs par défaut */
  }
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
  const hex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  const tint = data.tint
  return {
    palette: paletteIds.find((id) => id === data.palette) ?? 'hune',
    tint: Array.isArray(tint) && tint.length === 2 && tint.every(hex) ? (tint as Tint) : defaultTint,
    glow: data.glow === 'soft' || data.glow === 'vivid' ? data.glow : 'normal',
    icons: data.icons === 16 || data.icons === 12 ? data.icons : 20,
    text: data.text === 'large' || data.text === 'small' ? data.text : 'normal',
    menuHints: bool(data.menuHints, defaultPrefs.menuHints),
    motion: bool(data.motion, defaultPrefs.motion),
    ascii: bool(data.ascii, defaultPrefs.ascii),
    menu: bool(data.menu, defaultPrefs.menu),
    hidden: Array.isArray(data.hidden) ? moduleIds.filter((id) => (data.hidden as unknown[]).includes(id)) : [],
  }
}

function read(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(KEY))
  } catch {
    return defaultPrefs
  }
}

let current = read()
const listeners = new Set<() => void>()

/** Pose les attributs sur <html> : appelé au démarrage (main.tsx) puis à chaque changement. */
export function applyPrefs(p: Prefs = current) {
  const d = document.documentElement.dataset
  d.icons = String(p.icons)
  d.text = p.text
  d.hints = p.menuHints ? 'on' : 'off'
  d.motion = p.motion ? 'on' : 'off'
  d.ascii = p.ascii ? 'on' : 'off'
  d.menu = p.menu ? 'on' : 'off'
  paint(p)
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* navigation privée : vaut pour cette visite */
  }
  applyPrefs(current)
  listeners.forEach((l) => l())
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
