// Les couleurs de Hune : un thème = quelques teintes, et toutes les autres couleurs s'en déduisent.
// Les clartés sont fixées ici (OKLCH : même clarté = même lumière pour l'œil, quelle que soit la
// teinte). Le texte reste donc lisible sur tout le dégradé, même avec des couleurs choisies à la main.

export type Mode = 'dark' | 'light'
export type Glow = 'soft' | 'normal' | 'vivid'
export type Tint = [string, string]

/** Une teinte : angle (0 à 360) et force de la couleur (0 = gris) */
type Hue = readonly [hue: number, chroma: number]

interface Palette { id: string; label: string; hues: readonly [Hue, Hue, Hue] }

/** Thèmes à dégradé. « hune » (noir et blanc, par défaut) reste écrit dans index.css. */
export const palettes = [
  { id: 'ocean', label: 'Océan', hues: [[255, 0.12], [205, 0.09], [275, 0.12]] },
  { id: 'aurora', label: 'Aurore', hues: [[175, 0.1], [285, 0.13], [225, 0.1]] },
  { id: 'dusk', label: 'Crépuscule', hues: [[300, 0.13], [35, 0.12], [345, 0.12]] },
  { id: 'ember', label: 'Braise', hues: [[25, 0.12], [65, 0.1], [5, 0.11]] },
  { id: 'forest', label: 'Forêt', hues: [[160, 0.08], [195, 0.07], [145, 0.08]] },
  { id: 'amethyst', label: 'Améthyste', hues: [[290, 0.14], [325, 0.12], [265, 0.13]] },
  { id: 'rose', label: 'Rose', hues: [[355, 0.12], [320, 0.11], [20, 0.1]] },
  { id: 'midnight', label: 'Minuit', hues: [[265, 0.06], [285, 0.06], [240, 0.05]] },
  { id: 'sand', label: 'Sable', hues: [[75, 0.05], [50, 0.06], [95, 0.04]] },
] as const satisfies readonly Palette[]

export type PaletteId = 'hune' | 'custom' | (typeof palettes)[number]['id']
export const paletteIds: readonly PaletteId[] = ['hune', ...palettes.map((p) => p.id), 'custom']
export const defaultTint: Tint = ['#4da3ff', '#a970ff']

/* ---------- OKLCH et sRGB ---------- */

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const linearRgb = (hex: string) => [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))

function oklchToLinear(l: number, c: number, h: number): number[] {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ]
}

/** Couleur la plus proche que l'écran sait afficher : on garde clarté et teinte, on baisse la force. */
function oklch(l: number, c: number, h: number): string {
  let rgb = oklchToLinear(l, c, h)
  while (c > 0 && rgb.some((v) => v < -0.0005 || v > 1.0005)) {
    c = Math.max(0, c - 0.004)
    rgb = oklchToLinear(l, c, h)
  }
  return `#${rgb.map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0')).join('')}`
}

/** Teinte et force d'une couleur choisie à la main ; sa clarté est ignorée, Hune la règle. */
function hueOf(hex: string): Hue {
  const [r, g, b] = linearRgb(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [(Math.atan2(B, A) * 180) / Math.PI, Math.min(0.14, Math.hypot(A, B) * 0.8)]
}

/** Écart de lumière entre deux couleurs (règle WCAG) : 4,5 au moins pour lire sans effort. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = linearRgb(hex)
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/* ---------- Le thème complet ---------- */

const glows: Record<Glow, { dark: [number, number]; light: [number, number] }> = {
  // clarté du dégradé, puis force de la couleur
  soft: { dark: [0.255, 0.6], light: [0.925, 0.4] },
  normal: { dark: [0.32, 0.9], light: [0.895, 0.65] },
  vivid: { dark: [0.365, 1.25], light: [0.87, 1] },
}

export type Colors = Record<
  '--bg' | '--panel' | '--panel-2' | '--fg' | '--dim' | '--rule' | '--green' | '--ok' | '--accent' | '--warn' | '--crit' | '--glow-1' | '--glow-2' | '--glow-3',
  string
>

/** Toutes les couleurs d'un thème ; null pour « hune », dont les couleurs sont dans index.css. */
export function colorsOf(id: PaletteId, mode: Mode, glow: Glow, tint: Tint): Colors | null {
  if (id === 'hune') return null
  const [a, b] = tint.map(hueOf)
  const hues: readonly Hue[] = palettes.find((p) => p.id === id)?.hues ?? [a, b, a]
  const [h, force] = hues[0]
  const k = Math.min(1, force / 0.1) // un thème presque gris garde des cartes presque grises
  const [gl, gc] = glows[glow][mode]
  const [glow1, glow2, glow3] = hues.map(([hue, c]) => oklch(gl, c * gc, hue))
  const shared = { '--glow-1': glow1, '--glow-2': glow2, '--glow-3': glow3 }
  // Le vert « en direct », l'orange et le rouge gardent leur teinte : ils ont un sens.
  return mode === 'dark'
    ? {
        '--bg': oklch(0.17, 0.025 * k, h), '--panel': oklch(0.21, 0.028 * k, h), '--panel-2': oklch(0.27, 0.034 * k, h),
        '--fg': oklch(0.96, 0.01 * k, h), '--dim': oklch(0.78, 0.03 * k, h), '--rule': oklch(0.36, 0.036 * k, h),
        '--ok': oklch(0.74, 0.04 * k, h), '--accent': oklch(0.87, 0.07 * k, hues[1][0]),
        '--green': '#c8f56c', '--warn': '#f2bd5c', '--crit': '#ff9a86', ...shared,
      }
    : {
        '--bg': oklch(0.955, 0.016 * k, h), '--panel': oklch(0.985, 0.007 * k, h), '--panel-2': oklch(0.925, 0.022 * k, h),
        '--fg': oklch(0.21, 0.025 * k, h), '--dim': oklch(0.44, 0.035 * k, h), '--rule': oklch(0.85, 0.028 * k, h),
        '--ok': oklch(0.56, 0.045 * k, h), '--accent': oklch(0.36, 0.09 * k, hues[1][0]),
        '--green': '#335a00', '--warn': '#774c00', '--crit': '#9c3420', ...shared,
      }
}
