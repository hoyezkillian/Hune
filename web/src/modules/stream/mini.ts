// Le live (et son chat) en petit : allumé ou non, dans quel coin et à quelle taille.
// Gardé dans le navigateur, partagé entre HUNE Studio (qui l'allume) et la mini-fenêtre.
import { useSyncExternalStore } from 'react'

export const corners = ['tl', 'tr', 'bl', 'br'] as const
export type Corner = (typeof corners)[number]
export interface Mini {
  /** le retour vidéo */
  on: boolean
  chat: boolean
  corner: Corner
  width: number
  chatHeight: number
}

export const minWidth = 200
export const maxWidth = 720
const defaults: Mini = { on: false, chat: false, corner: 'br', width: 340, chatHeight: 240 }
const KEY = 'hune-mini-live'

export const clampWidth = (w: number) => Math.round(Math.max(minWidth, Math.min(maxWidth, w)))

export const clampChat = (h: number) => Math.round(Math.max(110, Math.min(900, h)))

/** Relit ce qui est enregistré ; une valeur inconnue reprend sa valeur par défaut. */
export function parseMini(raw: string | null): Mini {
  let data: Partial<Mini> | null = null
  try { data = JSON.parse(raw ?? '') } catch { /* rien d'enregistré, ou illisible */ }
  return {
    on: data?.on === true,
    chat: data?.chat === true,
    corner: corners.find((c) => c === data?.corner) ?? defaults.corner,
    width: typeof data?.width === 'number' ? clampWidth(data.width) : defaults.width,
    chatHeight: typeof data?.chatHeight === 'number' ? clampChat(data.chatHeight) : defaults.chatHeight,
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
const listeners = new Set<() => void>()
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
const notify = () => listeners.forEach((l) => l())

export function setMini(patch: Partial<Mini>) {
  mini = { ...mini, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(mini)) } catch { /* navigation privée : vaut pour cette visite */ }
  notify()
}
export const useMini = () => useSyncExternalStore(subscribe, () => mini)

/**
 * Suit si un élément de la page est à l'écran. `watch` se pose en `ref` autour de lui :
 * tant qu'on le voit, la mini-fenêtre n'en montre pas une deuxième copie.
 */
function onScreen() {
  let seen = false
  const set = (next: boolean) => {
    if (next === seen) return
    seen = next
    notify()
  }
  const watch = (el: HTMLElement | null) => {
    if (!el) return
    set(el.getClientRects().length > 0)
    const observer = new IntersectionObserver(([e]) => set(e.intersectionRatio > 0.15), { threshold: [0, 0.15, 0.3] })
    observer.observe(el)
    return () => { observer.disconnect(); set(false) }
  }
  return { watch, useSeen: () => useSyncExternalStore(subscribe, () => seen) }
}

/** Le grand aperçu : OBS n'a ainsi jamais deux aperçus à fournir. */
export const { watch: watchStage, useSeen: useStageSeen } = onScreen()
/** Le grand chat de HUNE Studio */
export const { watch: watchChat, useSeen: useChatSeen } = onScreen()
