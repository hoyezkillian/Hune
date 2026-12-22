// Panneau « Personnaliser » : cocher les widgets voulus, les monter ou descendre, choisir leur largeur.
import { IconArrowDown, IconArrowUp } from '../../components/icons'
import { catalog, defaultLayout, moveWidget, resizeWidget, toggleWidget, type Placed } from './layout'

export function CustomizePanel({ layout, onChange, onDone }: { layout: Placed[]; onChange: (l: Placed[]) => void; onDone: () => void }) {
  // Les widgets affichés d'abord (dans leur ordre), puis ceux qui sont masqués.
  const shown = layout.map((p) => ({ ...catalog.find((c) => c.id === p.id)!, size: p.size }))
  const hidden = catalog.filter((c) => !layout.some((p) => p.id === c.id))

  return (
    <section data-anchor="customize" className="card customize" aria-labelledby="customize-title">
      <header className="card-head">
        <h2 id="customize-title">Personnaliser la vue d’ensemble</h2>
        <div className="card-action">
          <button type="button" className="button button-sm" onClick={() => onChange(defaultLayout())}>Par défaut</button>
          <button type="button" className="button button-sm button-primary" onClick={onDone}>Terminé</button>
        </div>
      </header>
      <div className="card-body">
        <p className="muted small customize-help">Coche ce que tu veux voir et range avec les flèches.</p>
        <ul className="customize-list">
          {shown.map((w, i) => (
            <li key={w.id} className="is-on">
              <label className="check">
                <input type="checkbox" checked onChange={() => onChange(toggleWidget(layout, w.id))} />
                <span><b>{w.name}</b><span className="muted small">{w.hint}</span></span>
              </label>
              <div className="customize-tools">
                <div className="segmented" role="group" aria-label={`Largeur de ${w.name}`}>
                  <button type="button" className={w.size === 'half' ? 'is-active' : ''} aria-pressed={w.size === 'half'} onClick={() => onChange(resizeWidget(layout, w.id, 'half'))}>demi</button>
                  <button type="button" className={w.size === 'full' ? 'is-active' : ''} aria-pressed={w.size === 'full'} onClick={() => onChange(resizeWidget(layout, w.id, 'full'))}>large</button>
                </div>
                <button type="button" className="icon-button" disabled={i === 0} aria-label={`Monter ${w.name}`} title="Monter" onClick={() => onChange(moveWidget(layout, w.id, -1))}><IconArrowUp /></button>
                <button type="button" className="icon-button" disabled={i === shown.length - 1} aria-label={`Descendre ${w.name}`} title="Descendre" onClick={() => onChange(moveWidget(layout, w.id, 1))}><IconArrowDown /></button>
              </div>
            </li>
          ))}
          {hidden.map((w) => (
            <li key={w.id}>
              <label className="check">
                <input type="checkbox" checked={false} onChange={() => onChange(toggleWidget(layout, w.id))} />
                <span><b>{w.name}</b><span className="muted small">{w.hint}</span></span>
              </label>
              <span className="tag">masqué</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
