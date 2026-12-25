// Bandeau d'un bloc pendant le rangement (poignée, « Régler », masquer), et le coin à tirer.
import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { IconClose, IconGrip } from '../../components/icons'
import { moveWidget, resizeWidget, toggleWidget, type Placed } from './layout'

const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface HandleProps {
  widget: Placed
  name: string
  layout: Placed[]
  onChange: (l: Placed[]) => void
  onSettings: () => void
}

export function WidgetHandle({ widget, name, layout, onChange, onSettings }: HandleProps) {
  const { id } = widget
  const grip = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)

  // Changer un bloc de place dans la page lui fait perdre le focus : on le rend, pour enchaîner les flèches.
  useLayoutEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    grip.current?.focus()
    grip.current?.scrollIntoView({ block: 'nearest' })
  }, [layout])

  const onKeyDown = (e: KeyboardEvent) => {
    const arrow = arrows[e.key]
    if (!arrow) return
    e.preventDefault()
    const next = moveWidget(layout, id, arrow[0] + arrow[1] < 0 ? -1 : 1)
    if (next === layout) return
    refocus.current = true
    onChange(next)
  }

  const position = layout.findIndex((w) => w.id === id) + 1
  return (
    <div className="widget-handle">
      <button ref={grip} type="button" className="icon-button widget-grip" aria-label={`Déplacer ${name} avec les flèches, place ${position} sur ${layout.length}`} title="Glisse le bloc, ou utilise les flèches du clavier" onKeyDown={onKeyDown}>
        <IconGrip />
      </button>
      <b>{name}</b>
      <button type="button" className="button" aria-label={`Régler ${name}`} onClick={onSettings}>Régler</button>
      <button type="button" className="icon-button" aria-label={`Masquer ${name}`} title="Masquer" onClick={() => onChange(toggleWidget(layout, id))}>
        <IconClose />
      </button>
    </div>
  )
}

/** Le coin en bas à droite : on le tire, ou on utilise les flèches du clavier. */
export function WidgetCorner({ widget, name, layout, pulled, onGrab, onChange }: {
  widget: Placed
  name: string
  layout: Placed[]
  /** Le coin est tenu : la taille s'affiche */
  pulled: boolean
  onGrab: (e: PointerEvent<HTMLElement>) => void
  onChange: (l: Placed[]) => void
}) {
  const { id, w, h } = widget
  const onKeyDown = (e: KeyboardEvent) => {
    const arrow = arrows[e.key]
    if (!arrow) return
    e.preventDefault()
    onChange(resizeWidget(layout, id, { w: w + arrow[0], h: h + arrow[1] }))
  }
  return (
    <>
      {pulled && <span className="widget-measure" role="status">{w} × {h}</span>}
      <button type="button" className="widget-corner" aria-label={`Taille de ${name} : ${w} en largeur, ${h} en hauteur. Flèches pour changer.`} title="Tire pour changer la taille" onPointerDown={onGrab} onKeyDown={onKeyDown} />
    </>
  )
}
