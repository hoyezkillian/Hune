// Le fond du panneau : noir, blanc, ou les couleurs de Hune. Posé sur le panneau lui-même, pour que
// l'aperçu des réglages garde le sien au milieu d'une page d'une autre couleur.
import type { CSSProperties } from 'react'
import { colorsOf, defaultTint, paletteIds, type Glow } from '../../core/palettes'
import type { PanelSettings, PanelTheme } from '../../core/types'

export function modeOf(s: Pick<PanelSettings, 'look' | 'theme'>): 'dark' | 'light' {
  return s.look === 'hune' ? s.theme.mode : s.look
}

export function lookOf(s: Pick<PanelSettings, 'look' | 'theme'> | null): { 'data-look': 'dark' | 'light'; 'data-glow'?: true; style?: CSSProperties } {
  if (!s) return { 'data-look': 'dark' }
  const mode = modeOf(s)
  const colors = s.look === 'hune' ? themeColors(s.theme) : null
  return colors ? { 'data-look': mode, 'data-glow': true, style: colors as CSSProperties } : { 'data-look': mode }
}

function themeColors(t: PanelTheme) {
  const palette = paletteIds.find((id) => id === t.palette) ?? 'hune'
  const glow: Glow = t.glow === 'soft' || t.glow === 'vivid' ? t.glow : 'normal'
  return colorsOf(palette, t.mode, glow, t.tint.length === 2 ? t.tint : defaultTint)
}
