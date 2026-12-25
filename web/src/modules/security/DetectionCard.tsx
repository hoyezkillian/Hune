import { Help } from '../../components/Help'
import { Card } from '../../components/ui'
import { timeAgo } from '../../core/format'
import { isStore } from '../../core/edition'
import { ActionButton } from '../actions/ActionButton'
import { closeAction, ipAction } from '../actions/actions'
import { useActions } from '../actions/context'
import type { Attacker, LoginMethod, SecurityReport, Status } from '../../core/types'
import { riskLabel, riskStatus } from './issues'

// Carte « Détection » : score de risque, sources d'échecs de connexion,
// connexions suspectes et nouveaux ports. Tout est calculé par l'agent (detect.go).

const methodLabel: Record<LoginMethod, string> = { ssh: 'SSH', rdp: 'bureau à distance', network: 'accès réseau', local: 'session locale' }

export function DetectionCard({ r }: { r: SecurityReport }) {
  const d = r.detection
  const status = riskStatus(d.risk)
  const state = useActions()?.state
  const nothing = d.attackers.length + d.suspicious.length + d.newPorts.length === 0

  return (
    <Card
      anchor="detection" title="Ce que Hune a repéré"
      help="risk"
      flush
      action={<span className="mono muted">risque {riskLabel[d.risk.level]} · {d.risk.score}/100</span>}
    >
      <div className="risk">
        <div className="risk-head">
          <span className="risk-score">{d.risk.score}</span>
          <span className="muted small">/ 100</span>
        </div>
        <div className="meter" role="meter" aria-valuenow={d.risk.score} aria-valuemin={0} aria-valuemax={100} aria-label="Score de risque">
          <div className={`meter-fill fill-${status}`} style={{ width: `${Math.max(2, d.risk.score)}%` }} />
        </div>
        {d.risk.factors.length === 0
          ? <p className="muted small">Rien à signaler.</p>
          : (
            <ul className="risk-factors small">
              {d.risk.factors.map((f) => <li key={f.text}><span className="mono">+{f.points}</span> {f.text}</li>)}
            </ul>
          )}
      </div>

      <ul className="items">
        {d.attackers.slice(0, 8).map((a) => <AttackerItem key={a.source} a={a} />)}
        {d.suspicious.map((s) => (
          <li key={`${s.process}-${s.remoteIp}-${s.remotePort}-${s.localPort}`} className={`accent-${s.severity}`}>
            <div className="item-top">
              <span><b>Connexion suspecte</b> <span className="muted small">{s.process}</span></span>
              <span className="mono muted small">{s.remoteIp}:{s.remotePort}</span>
            </div>
            <div className="muted small">{s.reason}</div>
            {state && (
              <div className="row-actions">
                <ActionButton action={ipAction(state, s.remoteIp)} />
                <ActionButton action={closeAction(state, s.process)} />
              </div>
            )}
          </li>
        ))}
        {d.newPorts.map((p) => (
          <li key={p.port} className="accent-warning">
            <div className="item-top">
              <span><b>Nouveau port ouvert</b> <span className="mono muted small">{p.port}</span></span>
              <time className="muted small" dateTime={p.since}>{timeAgo(p.since)}</time>
            </div>
            <div className="muted small">{p.process} vient de l’ouvrir. Si tu ne connais pas ce programme, vérifie-le.</div>
            {state && <div className="row-actions"><ActionButton action={closeAction(state, p.process)} /></div>}
          </li>
        ))}
        {nothing && (
          <li className="muted small">
            {r.events.available
              ? 'Tout est calme.'
              : isStore ? 'Rien de suspect.' : 'Rien de suspect. Les mots de passe ratés s’affichent en mode admin.'}
          </li>
        )}
      </ul>
    </Card>
  )
}

function AttackerItem({ a }: { a: Attacker }) {
  const state = useActions()?.state
  const level: Status = a.succeeded ? 'critical' : a.blocked ? 'ok' : a.bruteForce ? 'critical' : 'warning'
  return (
    <li className={`accent-${level}`}>
      <div className="item-top">
        <span>
          <b>{a.bruteForce ? 'Attaque par mots de passe' : 'Mots de passe ratés'}</b>{a.bruteForce && <> <Help term="bruteForce" /></>}{' '}
          <span className="mono muted small">{a.source}</span>
          {a.scope && <> <span className={`tag ${a.scope === 'internet' ? 'tag-warn' : ''}`}>{a.scope === 'internet' ? 'Internet' : 'réseau local'}</span></>}
          {a.blocked && <> <span className="tag">bloquée</span></>}
        </span>
        <time className="muted small" dateTime={a.last}>{timeAgo(a.last)}</time>
      </div>
      <div className="muted small">
        {a.failures} essai{a.failures > 1 ? 's' : ''} raté{a.failures > 1 ? 's' : ''}
        {a.method && ` · ${methodLabel[a.method]}`}
        {a.users.length > 0 && <> · comptes essayés : <span className="mono">{a.users.join(', ')}</span></>}
        {a.succeeded && <> · <b>a fini par se connecter</b></>}
      </div>
      {state && <div className="row-actions"><ActionButton action={ipAction(state, a.source)} /></div>}
    </li>
  )
}
