import { mark } from '../../core/format'
import { useMemo, useState } from 'react'
import { Card } from '../../components/ui'
import type { Game, Goal } from '../../core/types'
import { loadHidden, loadTime, saveHidden, saveTime, suggest, TIMES } from './tonight'

/** « À quoi je joue ce soir ? » : une question (combien de temps ?), une réponse. */
export function TonightCard({ library, goals, onSelect }: { library: Game[]; goals: Goal[]; onSelect: (appId: number) => void }) {
  const [minutes, setMinutes] = useState(loadTime)
  const [hidden, setHidden] = useState(loadHidden)
  const [skip, setSkip] = useState(0) // « Une autre idée » : on avance dans la liste
  const [now] = useState(() => new Date())
  const list = useMemo(() => suggest(library, goals, minutes, now, hidden), [library, goals, minutes, now, hidden])
  const pick = list.length > 0 ? list[skip % list.length] : null

  const choose = (m: number) => {
    setMinutes(m)
    setSkip(0)
    saveTime(m)
  }
  const hide = (next: Set<number>) => {
    setHidden(next)
    saveHidden(next)
  }

  return (
    <Card anchor="tonight" title="À quoi je joue ce soir ?">
      <p className="muted small tonight-ask" id="tonight-time">Tu as combien de temps ?</p>
      <div className="segmented" role="group" aria-labelledby="tonight-time">
        {TIMES.map((t) => (
          <button key={t.minutes} type="button" className={minutes === t.minutes ? 'is-active' : ''} aria-pressed={minutes === t.minutes} onClick={() => choose(t.minutes)}>{t.label}</button>
        ))}
      </div>

      {pick ? (
        <div className="tonight-pick" aria-live="polite">
          <img key={pick.game.appId} src={pick.game.headerUrl} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          <div>
            <button type="button" className="tonight-name" onClick={() => onSelect(pick.game.appId)} title="Voir la fiche de ce jeu">{pick.game.name}</button>
            <ul className="tonight-why">{pick.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
          <div className="row-buttons">
            <a className="button button-sm button-primary" href={`steam://${pick.game.installed ? 'rungameid' : 'install'}/${pick.game.appId}`}>{pick.game.installed ? 'Jouer' : 'Installer'}</a>
            {list.length > 1 && <button type="button" className="button button-sm" onClick={() => setSkip((s) => s + 1)}>Une autre idée</button>}
            <button type="button" className="linklike small" onClick={() => hide(new Set(hidden).add(pick.game.appId))}>Ne plus proposer</button>
          </div>
        </div>
      ) : (
        <p className="empty muted">{library.some((g) => g.installed) || minutes >= 120 ? 'Plus aucun jeu à proposer.' : 'Aucun jeu installé pour l’instant. Avec 2 h ou plus, je te propose aussi des jeux à installer.'}</p>
      )}
      {hidden.size > 0 && (
        <p className="muted small tonight-hidden">{hidden.size} jeu{mark(hidden.size, 'x')} jamais proposé{mark(hidden.size)} · <button type="button" className="linklike" onClick={() => hide(new Set())}>tout remettre</button></p>
      )}
    </Card>
  )
}
