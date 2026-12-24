// Bandeau d'un bloc pendant le rangement : poignée (flèches du clavier), largeur, masquer.
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { IconClose, IconGrip } from '../../components/icons'
import { catalog, moveWidget, resizeWidget, toggleWidget, type Placed } from './layout'

export function WidgetHandle({ widget, layout, onChange }: { widget: Placed; layout: Placed[]; onChange: (l: Placed[]) => void }) {
  const { id, size } = widget
  const name = catalog.find((c) => c.id === id)!.name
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
    const delta = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0
    if (!delta) return
    e.preventDefault()
    const next = moveWidget(layout, id, delta)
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
      <button type="button" className="button widget-size" aria-label={`${size === 'full' ? 'Réduire' : 'Élargir'} ${name}`} onClick={() => onChange(resizeWidget(layout, id, size === 'full' ? 'half' : 'full'))}>
        {size === 'full' ? 'Réduire' : 'Élargir'}
      </button>
      <button type="button" className="icon-button" aria-label={`Masquer ${name}`} title="Masquer" onClick={() => onChange(toggleWidget(layout, id))}>
        <IconClose />
      </button>
    </div>
  )
}
