// Pose les couleurs du thème choisi sur <html>. Elles sont aussi gardées toutes prêtes, pour que
// index.html et la fenêtre de lancement les affichent tout de suite, sans passage par le noir et blanc.
import { colorsOf, type Glow, type Mode, type PaletteId, type Tint } from './palettes'

/** Lu tel quel par index.html et agent/internal/launcher/page.go */
const KEY = 'hune-colors'

export function paint(look: { palette: PaletteId; glow: Glow; tint: Tint }) {
  const root = document.documentElement
  const mode: Mode = root.dataset.theme === 'light' ? 'light' : 'dark'
  const colors = colorsOf(look.palette, mode, look.glow, look.tint)
  root.dataset.palette = look.palette
  root.style.cssText = colors ? Object.entries(colors).map(([k, v]) => `${k}:${v}`).join(';') : ''
  // Couleur de la barre de titre Windows (appli installée) : celle de la barre du haut.
  const bar = colors?.['--panel'] ?? getComputedStyle(root).getPropertyValue('--panel').trim()
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
  try {
    if (colors) localStorage.setItem(KEY, JSON.stringify({ mode, palette: look.palette, css: root.style.cssText, bg: colors['--bg'] }))
    else localStorage.removeItem(KEY)
  } catch {
    /* navigation privée */
  }
}
