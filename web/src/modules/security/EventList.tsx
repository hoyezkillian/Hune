import { timeAgo } from '../../core/format'
import { ActionButton } from '../actions/ActionButton'
import { eventActions } from '../actions/actions'
import { useActions } from '../actions/context'
import type { SecurityEvent, SecurityEventKind } from '../../core/types'

const kindLabel: Record<SecurityEventKind, string> = {
  login_success: 'Connexion',
  login_failed: 'Mot de passe raté',
  sudo: 'Commande administrateur',
  port_scan: 'Quelqu’un teste tes ports',
  service_down: 'Service en panne',
  lockout: 'Compte verrouillé',
  account_change: 'Changement de compte',
  log_cleared: 'Journal effacé',
  protection: 'Protection',
  breach: 'Intrusion possible',
  suspicious: 'Connexion suspecte',
  new_port: 'Nouveau port',
  resource: 'PC surchargé',
  backup: 'Sauvegarde',
  action: 'Action depuis Hune',
}

/** Liste avec une barre de couleur à gauche selon la gravité (comme les cours sur Hermes) */
export function EventList({ events, empty = 'Aucun événement.' }: { events: SecurityEvent[]; empty?: string }) {
  const ctx = useActions()
  const actions = ctx && eventActions(ctx.state, events)
  if (events.length === 0) return <p className="empty">{empty}</p>
  return (
    <ul className="items">
      {events.map((e) => (
        <li key={e.id} className={`accent-${e.severity}`}>
          <div className="item-top">
            <span><b>{kindLabel[e.kind]}</b> <span className="muted small">{e.machineId}</span></span>
            <time className="muted small" dateTime={e.time}>{timeAgo(e.time)}</time>
          </div>
          <div className="item-act">
            <div className="muted small">
              {e.message}
              {e.user && <> · <span className="mono">{e.user}</span></>}
              {e.sourceIp && <> · <span className="mono">{e.sourceIp}</span></>}
            </div>
            <ActionButton action={actions?.get(e.id)} />
          </div>
        </li>
      ))}
    </ul>
  )
}
