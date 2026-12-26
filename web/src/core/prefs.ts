// Réglages d'affichage (page Réglages) : gardés dans le navigateur et appliqués en attributs
// sur <html> (data-icons, data-text…), que index.css lit. Rien ne part vers l'agent.
import { useSyncExternalStore } from 'react'
import { defaultFamilies, footIds, moduleIds, parseFamilies, parseIcons, parseNames, type Family, type FootId, type MenuIconId, type ModuleId } from './menu'
import { paint } from './paint'
import { defaultTint, paletteIds, type Glow, type PaletteId, type Tint } from './palettes'

export type { ModuleId }

/** Ce qui peut faire apparaître une petite notification dans Hune (modules/notices) */
export const popupKinds = ['reminder', 'alert', 'task', 'news'] as const
export type PopupKind = (typeof popupKinds)[number]
export const popupPlaces = ['br', 'bl', 'tr'] as const
export type PopupPlace = (typeof popupPlaces)[number]

export type IconSize = 20 | 16 | 12

/** Place entre les lignes du menu */
export type MenuSpace = 'compact' | 'normal' | 'airy'

/** Largeur du menu, en pixels */
export const menuWidth = { min: 230, normal: 272, max: 380 }
export const clampWidth = (w: number) => Math.round(Math.min(menuWidth.max, Math.max(menuWidth.min, w)))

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
  menuSpace: MenuSpace
  menuWidth: number
  /** Petit cadre autour des icônes du menu */
  iconFrames: boolean
  /** Groupes du menu, dans l'ordre choisi (core/menu.ts) */
  families: Family[]
  /** Noms et icônes changés par la personne ; les autres gardent ceux de Hune */
  names: Partial<Record<ModuleId, string>>
  moduleIcons: Partial<Record<ModuleId, MenuIconId>>
  /** Liens retirés de la barre du haut */
  footHidden: FootId[]
  /** Petites notifications dans Hune : montrées ou non (coupées au départ ; un rappel, demandé exprès, n'en dépend pas), leur coin, et les sortes coupées */
  popups: boolean
  popupPlace: PopupPlace
  popupsOff: PopupKind[]
}

/** Ce que règle « Personnaliser le menu » */
export const defaultMenu = {
  icons: 20, menuHints: true, hidden: [], menuSpace: 'normal', menuWidth: menuWidth.normal, iconFrames: true,
  families: defaultFamilies, names: {}, moduleIcons: {}, footHidden: [],
} satisfies Partial<Prefs>

export const defaultPrefs: Prefs = { ...defaultMenu, palette: 'hune', tint: defaultTint, glow: 'normal', text: 'normal', motion: true, ascii: true, menu: true, popups: false, popupPlace: 'br', popupsOff: [] }

/** « Remettre l'affichage par défaut » : le rangement du menu et les choix de notifications restent. */
export const defaultLook = (p: Prefs): Prefs => ({
  ...defaultPrefs, families: p.families, names: p.names, moduleIcons: p.moduleIcons, hidden: p.hidden, footHidden: p.footHidden,
  popups: p.popups, popupPlace: p.popupPlace, popupsOff: p.popupsOff,
})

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
    menuSpace: data.menuSpace === 'compact' || data.menuSpace === 'airy' ? data.menuSpace : 'normal',
    menuWidth: typeof data.menuWidth === 'number' && Number.isFinite(data.menuWidth) ? clampWidth(data.menuWidth) : menuWidth.normal,
    iconFrames: bool(data.iconFrames, defaultPrefs.iconFrames),
    families: parseFamilies(data.families),
    names: parseNames(data.names),
    moduleIcons: parseIcons(data.moduleIcons),
    footHidden: Array.isArray(data.footHidden) ? footIds.filter((id) => (data.footHidden as unknown[]).includes(id)) : [],
    popups: bool(data.popups, defaultPrefs.popups),
    popupPlace: popupPlaces.find((c) => c === data.popupPlace) ?? defaultPrefs.popupPlace,
    popupsOff: Array.isArray(data.popupsOff) ? popupKinds.filter((k) => (data.popupsOff as unknown[]).includes(k)) : [],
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
  d.space = p.menuSpace
  d.frames = p.iconFrames ? 'on' : 'off'
  // Sur <body> : paint() réécrit tout le style de <html>
  document.body.style.setProperty('--menu-width', `${p.menuWidth}px`)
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

export const getPrefs = () => current

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}
