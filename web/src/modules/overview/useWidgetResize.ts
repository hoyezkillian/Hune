// Changer la taille d'un bloc en tirant son coin (souris, doigt ou stylet). La taille suit les
// colonnes et les rangées de la page ; le calcul est dans layout.ts (pulledSize).
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { pulledSize, resizeWidget, type Placed, type WidgetId } from './layout'
import { gridSizeOf } from './useWidgetDrag'

interface Options {
  gridRef: RefObject<HTMLDivElement | null>
  layout: Placed[]
  preview: (l: Placed[]) => void
  commit: (l: Placed[]) => void
}

export function useWidgetResize({ gridRef, layout, preview, commit }: Options) {
  const [resizing, setResizing] = useState<WidgetId | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  useEffect(() => () => stopRef.current?.(), [])

  const startResize = useCallback((e: ReactPointerEvent<HTMLElement>, id: WidgetId) => {
    const grid = gridRef.current
    const block = e.currentTarget.closest<HTMLElement>('[data-widget]')
    if (e.button !== 0 || !e.isPrimary || !grid || !block || stopRef.current) return
    e.stopPropagation()
    const pointerId = e.pointerId
    const box = block.getBoundingClientRect()
    // Écart entre le pointeur et le vrai coin, et place du bloc dans la page si elle défile en route.
    const dx = box.right - e.clientX
    const dy = box.bottom - e.clientY
    const left = box.left + window.scrollX
    const top = box.top + window.scrollY
    let live = layout

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      const size = pulledSize(ev.clientX + dx + window.scrollX - left, ev.clientY + dy + window.scrollY - top, gridSizeOf(grid))
      const now = live.find((w) => w.id === id)
      if (!now || (now.w === size.w && now.h === size.h)) return
      live = resizeWidget(live, id, size)
      preview(live)
    }
    const stop = () => {
      stopRef.current = null
      document.documentElement.classList.remove('is-resizing-widget')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', onKey)
    }
    const end = (save: boolean) => {
      stop()
      setResizing(null)
      if (live === layout) return
      if (save) commit(live)
      else preview(layout)
    }
    const up = (ev: PointerEvent) => { if (ev.pointerId === pointerId) end(true) }
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pointerId) end(false) }
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(false) }

    stopRef.current = stop
    setResizing(id)
    document.documentElement.classList.add('is-resizing-widget')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKey)
  }, [gridRef, layout, preview, commit])

  return { resizing, startResize }
}
