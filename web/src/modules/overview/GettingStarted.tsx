// « Par où commencer » : ce qu'on peut faire dans chaque module, en mots simples.
// Pensé pour quelqu'un qui ouvre Hune pour la première fois.
import { isLive } from '../../core/api'
import { goTo } from '../../core/goto'
import { visibleGroups } from '../../core/modules'
import { usePrefs } from '../../core/prefs'

export function GettingStarted({ onHide }: { onHide: () => void }) {
  const groups = visibleGroups(usePrefs().hidden)
  return (
    <section className="card start" aria-labelledby="start-title">
      <div className="start-head">
        <div>
          <h2 id="start-title">Par où commencer ?</h2>
          <p className="muted">
            {isLive ? 'Choisis ce que tu veux faire.' : 'C’est une démo : clique partout, rien ne casse.'}
          </p>
        </div>
        <div className="start-actions">
          {isLive && <a className="button button-sm button-primary" href="#/setup">Configurer en 5 min</a>}
          <button type="button" className="button button-sm" onClick={() => goTo('settings', ['menu-modules'])}>Choisir mes modules</button>
          <button type="button" className="button button-sm" onClick={onHide}>Masquer ce guide</button>
        </div>
      </div>
      {groups.map((g) => (
        <div key={g.title} className="start-group">
          <h3 className="side-title">{g.title}</h3>
          <ul className="start-grid">
            {g.modules.map((m) => (
              <li key={m.id}>
                <a href={`#/${m.id}`}>
                  <span className="start-icon">{m.icon}</span>
                  <b>{m.name}</b>
                  <ul>{m.can.map((c) => <li key={c}>{c}</li>)}</ul>
                  <span className="start-go">Ouvrir <span aria-hidden>→</span></span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
