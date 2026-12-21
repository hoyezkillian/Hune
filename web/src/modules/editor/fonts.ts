// Polices des textes de HUNE Editor : mêmes fichiers (public/fonts) pour l'aperçu et pour
// la vidéo finale. Même liste côté agent : agent/internal/editor/text.go (Fonts).
import type { EditorText } from '../../core/types'

/**
 * em = taille CSS d'une taille « ASS » de 1 : libass règle la hauteur de ligne
 * (usWinAscent + usWinDescent), le navigateur règle le cadratin (unitsPerEm). Relevé dans chaque fichier.
 */
export const FONTS = [
  { id: 'montserrat', label: 'Montserrat', file: 'Montserrat-ExtraBold.ttf', em: 0.64, hint: 'net et moderne' },
  { id: 'poppins', label: 'Poppins', file: 'Poppins-Bold.ttf', em: 0.568, hint: 'rond, lisible' },
  { id: 'bebas', label: 'Bebas Neue', file: 'BebasNeue-Regular.ttf', em: 0.769, hint: 'titres YouTube' },
  { id: 'anton', label: 'Anton', file: 'Anton-Regular.ttf', em: 0.577, hint: 'mèmes, impact' },
  { id: 'bangers', label: 'Bangers', file: 'Bangers-Regular.ttf', em: 0.569, hint: 'BD, fun' },
  { id: 'marker', label: 'Marker', file: 'PermanentMarker-Regular.ttf', em: 0.701, hint: 'écrit au feutre' },
  { id: 'pacifico', label: 'Pacifico', file: 'Pacifico-Regular.ttf', em: 0.517, hint: 'manuscrit' },
  { id: 'mono', label: 'Mono', file: 'JetBrainsMono-ExtraBold.ttf', em: 0.639, hint: 'terminal' },
] as const
export type FontId = (typeof FONTS)[number]['id']

export const fontOf = (id: string) => FONTS.find((f) => f.id === id) ?? FONTS[0]
export const cssFamily = (id: string) => `"hune-${fontOf(id).id}", sans-serif`

let loaded = false
/** Charge les polices une fois (FontFace : le chemin suit l'adresse de la page, .exe ou GitHub Pages). */
export function loadFonts() {
  if (loaded || typeof FontFace === 'undefined') return
  loaded = true
  for (const f of FONTS) {
    const face = new FontFace(`hune-${f.id}`, `url(${new URL(`fonts/${f.file}`, document.baseURI).href})`)
    face.load().then((ff) => document.fonts.add(ff)).catch(() => { /* police manquante : repli sur la police du système */ })
  }
}

/** Tailles en pixels sur une image de 1080 de haut (comme côté agent). */
export const SIZES = [
  { id: 's', label: 'S', px: 44 },
  { id: 'm', label: 'M', px: 64 },
  { id: 'l', label: 'L', px: 92 },
  { id: 'xl', label: 'XL', px: 128 },
] as const

/** Taille d'un texte en pixels « 1080 » : libre (px) ou l'une des tailles S à XL. */
export const textPx = (t: { size: string; px?: number }) => t.px || SIZES.find((s) => s.id === t.size)?.px || 64

export const COLORS = [
  { hex: '#ffffff', label: 'Blanc' },
  { hex: '#ffd400', label: 'Jaune' },
  { hex: '#c8f56c', label: 'Vert' },
  { hex: '#ff4d4d', label: 'Rouge' },
  { hex: '#4da3ff', label: 'Bleu' },
  { hex: '#9146ff', label: 'Violet Twitch' },
  { hex: '#111111', label: 'Noir' },
] as const

export const STYLES = [
  { id: 'outline', label: 'Contour' },
  { id: 'box', label: 'Fond' },
  { id: 'shadow', label: 'Ombre' },
  { id: 'plain', label: 'Simple' },
] as const

export const ANIMS = [
  { id: 'none', label: 'Aucune' },
  { id: 'fade', label: 'Fondu' },
  { id: 'pop', label: 'Pop' },
  { id: 'slide', label: 'Glisse' },
] as const

/** Styles rapides : un clic règle police, taille, couleur, style, position et animation. */
export const PRESETS: { label: string; hint: string; style: Omit<EditorText, 'text' | 'start' | 'end' | 'always'> }[] = [
  { label: 'Titre', hint: 'gros, en haut', style: { font: 'bebas', size: 'xl', color: '#ffd400', style: 'outline', pos: 8, anim: 'pop' } },
  { label: 'Légende', hint: 'en bas, sobre', style: { font: 'montserrat', size: 'm', color: '#ffffff', style: 'outline', pos: 2, anim: 'fade' } },
  { label: 'Réaction', hint: 'au centre, fun', style: { font: 'bangers', size: 'xl', color: '#ffffff', style: 'outline', pos: 5, anim: 'pop' } },
  { label: 'Signature', hint: 'ta chaîne, en coin', style: { font: 'poppins', size: 's', color: '#ffffff', style: 'box', pos: 3, anim: 'none' } },
]

/** Nouveau texte : au moment où en est la vidéo, pour 4 s, style « Légende ». */
export function newText(at: number, duration: number): EditorText {
  const start = Math.max(0, Math.round(at * 10) / 10)
  return { text: 'Ton texte', ...PRESETS[1].style, start, end: Math.max(start + 0.5, Math.min(duration || start + 4, start + 4)), always: false }
}
