// Barre « Personnaliser » : les blocs masqués, à cliquer ou à glisser sur la page, et la sortie du mode.
import type { PointerEvent } from 'react'
import { IconPlus } from '../../components/icons'
import { defaultLayout, type Placed, type WidgetId, type WidgetInfo } from './layout'

interface Props {
  hidden: WidgetInfo[]
  dragging: WidgetId | null
  onGrab: (e: PointerEvent<HTMLElement>, id: WidgetId) => void
  onAdd: (id: WidgetId) => void
  onChange: (l: Placed[]) => void
  onCancel: () => void
  onDone: () => void
}

export function CustomizeBar({ hidden, dragging, onGrab, onAdd, onChange, onCancel, onDone }: Props) {
  return (
    <section data-anchor="customize" className="card customize" aria-labelledby="customize-title">
      <div className="customize-top">
        <div>
          <h2 id="customize-title">Range ta page</h2>
          <p className="muted small">Attrape un bloc et pose-le où tu veux.</p>
        </div>
        <div className="customize-actions">
          <button type="button" className="button button-sm" onClick={() => onChange(defaultLayout())}>Par défaut</button>
          <button type="button" className="button button-sm" onClick={onCancel}>Annuler</button>
          <button type="button" className="button button-sm button-primary" autoFocus onClick={onDone}>Terminé</button>
        </div>
      </div>
      {hidden.length > 0 && (
        <div className="customize-tray" role="group" aria-label="Blocs à ajouter">
          <span className="muted small">À ajouter</span>
          {hidden.map((w) => (
            <button
              key={w.id}
              type="button"
              className={`widget-chip ${dragging === w.id ? 'is-dragged' : ''}`}
              title={w.hint}
              aria-label={`Ajouter ${w.name}`}
              onPointerDown={(e) => onGrab(e, w.id)}
              onClick={() => onAdd(w.id)}
            >
              <IconPlus /> {w.name}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
