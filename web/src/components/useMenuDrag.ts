// Glisser une ligne du menu (module ou groupe), à la souris ou au doigt : une copie suit le
// pointeur et les autres lignes s'écartent en direct. Même principe que les blocs de la vue
// d'ensemble (modules/overview/useWidgetDrag.ts), en une seule colonne. Les calculs sont dans core/menu.ts.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { placeFamily, placeModule, rowKey, toRows, type Family, type ModuleId } from '../core/menu'

const START_PX = 4
const EDGE_PX = 40 // près du bord de la liste, elle défile toute seule

export function useMenuDrag(families: Family[], commit: (f: Family[]) => void) {
  const listRef = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<{ key: string; base: Family[]; live: Family[] } | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  useEffect(() => () => stopRef.current?.(), []) // menu fermé au milieu d'un geste

  const startDrag = (e: ReactPointerEvent<HTMLElement>, key: string) => {
    const list = listRef.current
    const source = list?.querySelector<HTMLElement>(`[data-row="${key}"]`)
    if (!list || !source || e.button !== 0 || !e.isPrimary || stopRef.current) return
    const { pointerId, clientX: startX, clientY: startY } = e
    const rect = source.getBoundingClientRect()
    let x = startX
    let y = startY
    let live = families
    let ghost: HTMLElement | null = null
    let frame = 0

    /** Combien des lignes données sont au-dessus du pointeur ? */
    const above = (keys: string[], bottomOf = (k: string) => k) => keys.filter((k) => {
      const box = (id: string) => list.querySelector(`[data-row="${id}"]`)!.getBoundingClientRect()
      return y > (box(k).top + box(bottomOf(k)).bottom) / 2
    }).length

    const follow = () => {
      if (!ghost) return
      const zoom = Number(ghost.style.zoom) || 1
      ghost.style.transform = `translate(${(rect.left + x - startX) / zoom}px, ${(rect.top + y - startY) / zoom}px)`
      const id = key.slice(2)
      const next = key.startsWith('m:')
        ? placeModule(live, id as ModuleId, above(toRows(live).map(rowKey).filter((k) => k !== key)))
        : placeFamily(live, id, above(live.filter((f) => f.id !== id).map((f) => `f:${f.id}`), (k) => {
            const last = live.find((f) => `f:${f.id}` === k)!.modules.at(-1)
            return last ? `m:${last}` : k
          }))
      if (toRows(next).map(rowKey).join() === toRows(live).map(rowKey).join()) return
      live = next
      setDrag((d) => d && { ...d, live: next })
    }
    const scroll = () => {
      const box = list.parentElement!.getBoundingClientRect()
      const over = y > box.bottom - EDGE_PX ? y - box.bottom + EDGE_PX : y < box.top + EDGE_PX ? y - box.top - EDGE_PX : 0
      if (over) {
        list.parentElement!.scrollTop += Math.max(-10, Math.min(10, over / 4))
        follow()
      }
      frame = requestAnimationFrame(scroll)
    }
    const begin = () => {
      ghost = source.cloneNode(true) as HTMLElement
      ghost.classList.add('menu-ghost')
      ghost.setAttribute('aria-hidden', 'true')
      ghost.inert = true
      ghost.style.width = `${source.offsetWidth}px`
      ghost.style.zoom = String(source.offsetWidth ? rect.width / source.offsetWidth : 1)
      document.body.append(ghost)
      document.documentElement.classList.add('is-dragging-widget')
      setDrag({ key, base: families, live })
      frame = requestAnimationFrame(scroll)
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      x = ev.clientX
      y = ev.clientY
      if (!ghost && Math.hypot(x - startX, y - startY) < START_PX) return
      if (!ghost) begin()
      follow()
    }
    const stop = () => {
      stopRef.current = null
      cancelAnimationFrame(frame)
      ghost?.remove()
      document.documentElement.classList.remove('is-dragging-widget')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', onKey, true)
    }
    const end = (save: boolean) => {
      const moved = ghost !== null
      stop()
      setDrag(null)
      if (moved && save) commit(live)
    }
    const up = (ev: PointerEvent) => { if (ev.pointerId === pointerId) end(true) }
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointerId) end(false) }
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(false) }
    stopRef.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKey, true)
  }

  return { listRef, drag, startDrag }
}
