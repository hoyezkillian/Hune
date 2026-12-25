import type { CSSProperties } from 'react'

/** Place un élément d'une scène, en unités du dessin (300 × 116) */
export const at = (x: number, y: number, scale = 1): CSSProperties => ({ transform: [`translate(${x}px, ${y}px)`, `scale(${scale})`].join(' ') })
/** Montre ou efface ; `low` = ce qu'il en reste une fois effacé */
export const seen = (on: boolean, low = 0): CSSProperties => ({ opacity: on ? 1 : low })
