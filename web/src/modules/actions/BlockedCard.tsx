import { Card } from '../../components/ui'
import { timeAgo } from '../../core/format'
import { ActionButton } from './ActionButton'
import { useActions } from './context'

/** Adresses bloquées depuis Hune, avec un bouton pour revenir en arrière */
export function BlockedCard() {
  const blocked = useActions()?.state.blocked ?? []
  if (blocked.length === 0) return null
  return (
    <Card anchor="blocked" title="Adresses bloquées" action={<span className="mono muted">{blocked.length}</span>} flush>
      <ul className="items">
        {blocked.map((b) => (
          <li key={b.ip}>
            <div className="item-top">
              <span><span className="mono">{b.ip}</span> <span className="muted small">{timeAgo(b.since)}</span></span>
              <ActionButton action={{ kind: 'unblock', target: b.ip }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
