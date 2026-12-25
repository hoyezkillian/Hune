// Où poser la bulle de la visite guidée, sans jamais cacher le bouton qu'elle explique.
export interface Rect { x: number; y: number; w: number; h: number }
export type Side = 'right' | 'left' | 'below' | 'above' | 'over'

const MARGIN = 16 // entre la bulle et le bord de l'écran
const GAP = 18 // entre la bulle et le cadre

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)))

/** La partie visible d'une zone, un peu élargie ; null si elle est hors de l'écran. */
export function visible(r: Rect, screen: { w: number; h: number }, pad: number): Rect | null {
  const x = Math.max(4, r.x - pad)
  const y = Math.max(4, r.y - pad)
  const w = Math.min(screen.w - 4, r.x + r.w + pad) - x
  const h = Math.min(screen.h - 4, r.y + r.h + pad) - y
  return w > 8 && h > 8 ? { x, y, w, h } : null
}

/**
 * On essaie autour de la zone éclairée, puis autour du bouton seul : dans une grande carte, la
 * bulle peut couvrir le reste de la carte mais pas le bouton. Sans cible, elle va au centre.
 */
export function placeBubble(area: Rect | null, button: Rect | null, bubble: { w: number; h: number }, screen: { w: number; h: number }): { x: number; y: number; side: Side } {
  const maxX = screen.w - bubble.w - MARGIN
  const maxY = screen.h - bubble.h - MARGIN
  const around = (r: Rect, order: Exclude<Side, 'over'>[], centered: boolean) => {
    const x = clamp(centered ? r.x + r.w / 2 - bubble.w / 2 : r.x, MARGIN, maxX)
    const y = clamp(r.y + r.h / 2 - bubble.h / 2, MARGIN, maxY)
    const spots = {
      right: { x: r.x + r.w + GAP, y, fits: r.x + r.w + GAP <= maxX },
      left: { x: r.x - GAP - bubble.w, y, fits: r.x - GAP - bubble.w >= MARGIN },
      below: { x, y: r.y + r.h + GAP, fits: r.y + r.h + GAP <= maxY },
      above: { x, y: r.y - GAP - bubble.h, fits: r.y - GAP - bubble.h >= MARGIN },
    }
    const side = order.find((s) => spots[s].fits)
    return side && { x: spots[side].x, y: spots[side].y, side }
  }
  const spot = (area && around(area, ['right', 'below', 'above', 'left'], true)) || (button && around(button, ['below', 'right', 'above', 'left'], false))
  if (spot) return spot
  const target = button ?? area
  // Aucune place autour (petit écran) : le bas de l'écran, ou le haut si le bouton est en bas.
  if (target) return { x: clamp(screen.w - bubble.w - MARGIN, MARGIN, maxX), y: target.y + target.h / 2 > screen.h / 2 ? MARGIN : Math.max(MARGIN, maxY), side: 'over' }
  return { x: Math.max(MARGIN, (screen.w - bubble.w) / 2), y: Math.max(MARGIN, (screen.h - bubble.h) / 2), side: 'over' }
}
