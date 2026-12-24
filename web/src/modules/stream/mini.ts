// Le retour du live en petit : allumé ou non, dans quel coin et à quelle taille.
// Gardé dans le navigateur, partagé entre HUNE Studio (qui l'allume) et la mini-fenêtre.
import { useSyncExternalStore } from 'react'

export const corners = ['tl', 'tr', 'bl', 'br'] as const
export type Corner = (typeof corners)[number]
export interface Mini { on: boolean; corner: Corner; width: number }

export const minWidth = 200
export const maxWidth = 720
const defaults: Mini = { on: false, corner: 'br', width: 340 }
const KEY = 'hune-mini-live'

export const clampWidth = (w: number) => Math.round(Math.max(minWidth, Math.min(maxWidth, w)))

/** Relit ce qui est enregistré ; une valeur inconnue reprend sa valeur par défaut. */
export function parseMini(raw: string | null): Mini {
  let data: Partial<Mini> | null = null
  try { data = JSON.parse(raw ?? '') } catch { /* rien d'enregistré, ou illisible */ }
  return {
    on: data?.on === true,
    corner: corners.find((c) => c === data?.corner) ?? defaults.corner,
    width: typeof data?.width === 'number' ? clampWidth(data.width) : defaults.width,
  }
}

/** Le coin le plus proche d'un point, dans une zone de l'écran */
export function nearestCorner(x: number, y: number, area: { left: number; top: number; right: number; bottom: number }): Corner {
  const right = x > (area.left + area.right) / 2
  return y > (area.top + area.bottom) / 2 ? (right ? 'br' : 'bl') : right ? 'tr' : 'tl'
}

/** Le coin d'arrivée quand on déplace la mini-fenêtre aux flèches du clavier (null : autre touche) */
export function cornerByKey(corner: Corner, key: string): Corner | null {
  switch (key) {
    case 'ArrowUp': return `t${corner[1]}` as Corner
    case 'ArrowDown': return `b${corner[1]}` as Corner
    case 'ArrowLeft': return `${corner[0]}l` as Corner
    case 'ArrowRight': return `${corner[0]}r` as Corner
    default: return null
  }
}

function read(): Mini {
  try { return parseMini(localStorage.getItem(KEY)) } catch { return defaults }
}

let mini = read()
let stageSeen = false
const listeners = new Set<() => void>()
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
const notify = () => listeners.forEach((l) => l())

export function setMini(patch: Partial<Mini>) {
  mini = { ...mini, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(mini)) } catch { /* navigation privée : vaut pour cette visite */ }
  notify()
}
export const useMini = () => useSyncExternalStore(subscribe, () => mini)

function setStageSeen(seen: boolean) {
  if (seen === stageSeen) return
  stageSeen = seen
  notify()
}

/**
 * À poser en `ref` autour du grand aperçu : tant qu'on le voit, la mini-fenêtre s'efface,
 * et OBS n'a jamais deux aperçus à fournir.
 */
export function watchStage(el: HTMLElement | null) {
  if (!el) return
  setStageSeen(el.getClientRects().length > 0)
  const observer = new IntersectionObserver(([e]) => setStageSeen(e.intersectionRatio > 0.15), { threshold: [0, 0.15, 0.3] })
  observer.observe(el)
  return () => { observer.disconnect(); setStageSeen(false) }
}
export const useStageSeen = () => useSyncExternalStore(subscribe, () => stageSeen)
