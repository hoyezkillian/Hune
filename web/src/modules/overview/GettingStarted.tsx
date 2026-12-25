// « Par où commencer » : une rangée avec tous les modules, et ce qu'ils font au survol.
// Pensé pour quelqu'un qui ouvre Hune pour la première fois.
import { isLive } from '../../core/api'
import { visibleGroups } from '../../core/modules'
import { editMenu } from '../../components/menuEditing'
import { usePrefs } from '../../core/prefs'
import { useBlock } from './blockContext'

export function GettingStarted({ onHide }: { onHide: () => void }) {
  const groups = visibleGroups(usePrefs())
  const hints = useBlock().shows('hints')
  return (
    <section className="card start" aria-labelledby="start-title">
      <div className="start-head">
        <h2 id="start-title">Par où commencer ?</h2>
        <p className="muted small">{isLive ? 'Choisis ce que tu veux faire.' : 'C’est une démo : clique partout, rien ne casse.'}</p>
        <div className="start-actions">
          {isLive && <a className="button button-sm button-primary" href="#/setup">Configurer en 5 min</a>}
          <button type="button" className="button button-sm" onClick={editMenu}>Choisir mes modules</button>
          <button type="button" className="button button-sm" onClick={onHide}>Masquer ce guide</button>
        </div>
      </div>
      <ul className="start-grid">
        {groups.flatMap((g) => g.modules).map((m) => (
          <li key={m.id}>
            <a href={`#/${m.id}`} title={m.can.join('. ')}>
              <span className="start-icon">{m.icon}</span>
              <span className="start-text"><b>{m.label}</b>{hints && <span>{m.sub}</span>}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
