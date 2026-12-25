// Barre « Personnaliser » : les blocs masqués, à cliquer ou à glisser sur la page, et la sortie du mode.
import type { PointerEvent } from 'react'
import { IconPlus } from '../../components/icons'
import { Choice } from '../settings/fields'
import { colChoices, defaultBoard, type Board, type Space, type WidgetId, type WidgetInfo } from './layout'

const spaceChoices: { value: Space; text: string }[] = [{ value: 'tight', text: 'Serré' }, { value: 'normal', text: 'Normal' }, { value: 'airy', text: 'Aéré' }]

interface Props {
  board: Board
  hidden: WidgetInfo[]
  dragging: WidgetId | null
  onGrab: (e: PointerEvent<HTMLElement>, id: WidgetId) => void
  onAdd: (id: WidgetId) => void
  onChange: (b: Partial<Board>) => void
  onCancel: () => void
  onDone: () => void
}

export function CustomizeBar({ board, hidden, dragging, onGrab, onAdd, onChange, onCancel, onDone }: Props) {
  return (
    <section data-anchor="customize" className="card customize" aria-labelledby="customize-title">
      <div className="customize-top">
        <div>
          <h2 id="customize-title">Ta page, à ta façon</h2>
          <p className="muted small">Glisse un bloc pour le déplacer, tire son coin pour l’agrandir, clique dessus pour le régler.</p>
        </div>
        <div className="customize-look">
          <div><span className="muted small">Espace</span><Choice label="Espace entre les blocs" value={board.space} options={spaceChoices} onChange={(space) => onChange({ space })} /></div>
          <div><span className="muted small">Colonnes</span><Choice label="Nombre de colonnes" value={board.cols} options={colChoices.map((n) => ({ value: n, text: n ? String(n) : 'Auto' }))} onChange={(cols) => onChange({ cols })} /></div>
        </div>
        <div className="customize-actions">
          <button type="button" className="button button-sm" onClick={() => onChange(defaultBoard())}>Par défaut</button>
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
