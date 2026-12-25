// Glisser-déposer des blocs de la vue d'ensemble, sans bibliothèque : événements « pointer »
// (souris, doigt et stylet passent par le même code), une copie du bloc qui suit le pointeur,
// et les autres blocs qui s'écartent en direct. Le calcul de la place est dans layout.ts.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { dropWidget, freshWidget, type GridSize, type Placed, type WidgetId } from './layout'

const START_PX = 5 // en dessous, c'est un clic
const EDGE_PX = 70 // près du bord de l'écran, la page défile toute seule

interface Options {
  layout: Placed[]
  editing: boolean
  /** Rangement provisoire, pendant le geste */
  preview: (l: Placed[]) => void
  /** Rangement choisi, à enregistrer */
  commit: (l: Placed[]) => void
}

const motionOff = () =>
  document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Échelle posée par la propriété CSS zoom (taille du texte dans les Réglages). */
const zoomOf = (el: HTMLElement) => (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1)

/** Mesures de la grille à l'écran, en mode édition. */
export function gridSizeOf(grid: HTMLElement): GridSize {
  const style = getComputedStyle(grid)
  const scale = zoomOf(grid)
  const gap = parseFloat(style.columnGap) * scale
  const cols = style.gridTemplateColumns.split(' ').length
  const width = grid.getBoundingClientRect().width
  return { cols, gap, colWidth: (width - gap * (cols - 1)) / cols, rowHeight: parseFloat(style.gridAutoRows) * scale }
}

export function useWidgetDrag({ layout, editing, preview, commit }: Options) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: WidgetId; base: Placed[] } | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const draggedRef = useRef(false)

  // Quitter la page au milieu d'un geste : tout nettoyer.
  useEffect(() => () => stopRef.current?.(), [])

  const startDrag = (e: ReactPointerEvent<HTMLElement>, id: WidgetId) => {
    const source = e.currentTarget
    const target = e.target as HTMLElement
    draggedRef.current = false
    if (e.button !== 0 || !e.isPrimary || stopRef.current) return
    const control = target.closest('button')
    if (control && control !== source && !control.classList.contains('widget-grip')) return
    // Au doigt, seul le bandeau attrape le bloc : ailleurs, on fait défiler la page.
    if (e.pointerType === 'touch' && !target.closest('.widget-handle, .widget-chip')) return

    const base = layout
    const widget = base.find((w) => w.id === id) ?? freshWidget(id)
    const isNew = !base.includes(widget)
    const pointerId = e.pointerId
    const startX = e.clientX
    const startY = e.clientY
    const rect = source.getBoundingClientRect()
    let x = startX
    let y = startY
    let live = base
    let ghost: HTMLElement | null = null
    let frame = 0
    let canScrollUp = false

    const follow = () => {
      if (!ghost) return
      const zoom = Number(ghost.style.zoom) || 1
      ghost.style.transform = `translate(${(rect.left + x - startX) / zoom}px, ${(rect.top + y - startY) / zoom}px)`
      const grid = gridRef.current
      if (!grid) return
      const box = grid.getBoundingClientRect()
      // Un bloc venu de la barre n'est ajouté que si on le tient au-dessus de la page.
      const next = isNew && y < box.top ? base : dropWidget(live, widget, x - box.left, y - box.top, gridSizeOf(grid))
      if (next.length === live.length && next.every((w, i) => w.id === live[i].id)) return
      live = next
      preview(next)
    }

    const scroll = () => {
      const bar = document.querySelector('.customize')?.getBoundingClientRect().bottom ?? 0
      const top = Math.max(bar, 0) + EDGE_PX / 2
      const bottom = window.innerHeight - EDGE_PX
      if (y > top) canScrollUp = true
      const speed = y > bottom ? (y - bottom) / 5 : y < top && canScrollUp ? (y - top) / 5 : 0
      if (speed) {
        window.scrollBy(0, Math.max(-14, Math.min(14, speed)))
        follow()
      }
      frame = requestAnimationFrame(scroll)
    }

    const begin = () => {
      draggedRef.current = true
      ghost = source.cloneNode(true) as HTMLElement
      ghost.classList.add('widget-ghost')
      ghost.setAttribute('aria-hidden', 'true')
      ghost.inert = true
      ghost.style.width = `${source.offsetWidth}px`
      ghost.style.height = `${source.offsetHeight}px`
      ghost.style.zoom = String(zoomOf(source))
      document.body.append(ghost)
      document.documentElement.classList.add('is-dragging-widget')
      setDrag({ id, base })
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
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', onKey)
    }
    const end = (result: Placed[], save: boolean) => {
      const moved = ghost !== null
      stop()
      if (!moved) return
      if (save) commit(result)
      else preview(result)
      setDrag(null)
    }
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end(live, true)
    }
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) end(base, false)
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') end(base, false)
    }
    stopRef.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKey)
  }

  // Les blocs glissent jusqu'à leur nouvelle place au lieu d'y sauter (technique « FLIP » :
  // on compare la position d'avant et d'après, puis on anime l'écart).
  const places = useRef(new Map<string, [number, number]>())
  useLayoutEffect(() => {
    const before = places.current
    const after = new Map<string, [number, number]>()
    if (editing) {
      const still = motionOff()
      gridRef.current?.querySelectorAll<HTMLElement>('[data-widget]').forEach((el) => {
        const id = el.dataset.widget!
        const at: [number, number] = [el.offsetLeft, el.offsetTop]
        after.set(id, at)
        const old = before.get(id)
        if (still || !old || (old[0] === at[0] && old[1] === at[1])) return
        el.animate(
          [{ transform: `translate(${old[0] - at[0]}px, ${old[1] - at[1]}px)` }, { transform: 'none' }],
          { duration: 200, easing: 'ease-out', composite: 'add' },
        )
      })
    }
    places.current = after
  }, [layout, editing])

  /** Vrai si le dernier appui était un glisser : le clic qui suit ne compte pas. */
  const wasDragged = useCallback(() => {
    const dragged = draggedRef.current
    draggedRef.current = false
    return dragged
  }, [])

  return { gridRef, dragging: drag?.id ?? null, base: drag?.base ?? null, startDrag, wasDragged }
}
