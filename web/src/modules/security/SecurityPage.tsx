import { useState } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Help } from '../../components/Help'
import { Tabs } from '../../components/Tabs'
import { Boxes, Card, PageHero, Stat, StatusDot } from '../../components/ui'
import { useSecurity, useSystem } from '../../core/api'
import { FullVersionNote } from '../../components/FullVersion'
import { isStore } from '../../core/edition'
import { agree, formatUptime, timeAgo } from '../../core/format'
import { ActionButton } from '../actions/ActionButton'
import { ActionsProvider } from '../actions/ActionsProvider'
import { BlockedCard } from '../actions/BlockedCard'
import type { SecurityReport, Status } from '../../core/types'
import { AlertsCard } from './AlertsCard'
import { DetectionCard } from './DetectionCard'
import { ElevateButton } from './ElevateButton'
import { EventList } from './EventList'
import { HistoryCard } from './HistoryCard'
import { findIssues, groupConnections, riskLabel, riskStatus } from './issues'
import { ScamCard } from './ScamCard'
import { lockArt } from './lockArt'

const filters: { value: Status | 'all'; label: string }[] = [
  { value: 'all', label: 'Tous' },
  { value: 'critical', label: 'Urgent' },
  { value: 'warning', label: 'À surveiller' },
  { value: 'ok', label: 'Info' },
]

const stateLabel = (s: string) => ({ running: 'actif', failed: 'en échec', disabled: 'désactivé' })[s] ?? 'arrêté'

const yesNo = (ok: boolean, yes: string, no: string) => <StatusDot status={ok ? 'ok' : 'critical'} label={ok ? yes : no} />

export function SecurityPage() {
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const { machines, error } = useSystem(5000)
  const { reports, error: secError } = useSecurity()
  const ids = Object.keys(reports)
  const id = selected && reports[selected] ? selected : ids.find((i) => machines.some((m) => m.id === i)) ?? ids[0]
  const r: SecurityReport | undefined = id ? reports[id] : undefined

  const parts = r && reportParts({ r, machines, filter, setFilter })
  const loading = <p className="empty">Lecture des données de sécurité…</p>

  return (
    <ActionsProvider>
      <AsciiBackdrop art={lockArt} />
      <PageHero
        title="HUNE Security"
        intro="Vois les risques, comprends-les, règle-les. Sans être un expert."
        aside={
          ids.length > 1 ? (
            <div className="segmented" role="group" aria-label="Machine">
              {ids.map((i) => (
                <button key={i} type="button" className={i === id ? 'is-active' : ''} aria-pressed={i === id} onClick={() => setSelected(i)}>{i}</button>
              ))}
            </div>
          ) : r ? <IssuesPill r={r} /> : undefined
        }
      />
      <AgentError error={error ?? secError} />
      <Tabs
        label="Parties de HUNE Security"
        tabs={[
          // Le vérificateur d'arnaque s'utilise sans attendre la lecture du PC
          { id: 'essential', label: 'L’essentiel', content: <><ScamCard className="mb" />{parts?.essential ?? loading}</> },
          { id: 'activity', label: 'Activité', content: parts?.activity ?? loading },
          { id: 'details', label: 'Détails techniques', content: parts?.details ?? loading },
        ]}
      />
    </ActionsProvider>
  )
}

function IssuesPill({ r }: { r: SecurityReport }) {
  const issues = findIssues(r)
  const worst = issues.some((i) => i.level === 'critical') ? 'critical' : issues.length ? 'warning' : 'ok'
  return (
    <span className={`pill ${worst === 'critical' ? 'is-critical' : ''}`}>
      <StatusDot status={worst} />
      {issues.length ? `${issues.length} point${issues.length > 1 ? 's' : ''} à vérifier` : 'Protection en place'}
    </span>
  )
}

/** Le contenu de chaque onglet, une fois le rapport du PC reçu */
function reportParts({ r, machines, filter, setFilter }: {
  r: SecurityReport
  machines: ReturnType<typeof useSystem>['machines']
  filter: Status | 'all'
  setFilter: (f: Status | 'all') => void
}) {
  const ev = r.events
  const failed = ev.items.filter((e) => e.kind === 'login_failed').length
  const exposed = r.listening.filter((l) => l.exposed)
  const internet = r.connections.filter((c) => c.scope === 'internet').length
  const fwOn = r.protection.firewall.filter((f) => f.enabled).length
  const issues = findIssues(r)
  const shown = filter === 'all' ? ev.items : ev.items.filter((e) => e.severity === filter)
  const groups = groupConnections(r)
  const risk = r.detection.risk

  return {
    essential: (
      <>
        <Boxes>
          <Stat label="Mots de passe ratés" help="failedLogins" value={ev.available ? failed : '—'} status={!ev.available ? undefined : failed ? 'warning' : 'ok'} sub={ev.available ? `dernières ${ev.hours} h` : isStore ? 'pas dans cette version' : 'visible en mode admin'} />
          <Stat label="Connexions en cours" help="connections" value={r.connections.length} sub={`${internet} vers Internet`} />
          <Stat label="Ports ouverts" help="ports" value={exposed.length} status={exposed.length > 12 ? 'warning' : undefined} sub="visibles depuis le réseau" />
          <Stat label="Score de risque" help="risk" value={<>{risk.score}<span className="muted small"> /100</span></>} status={riskStatus(risk)} sub={`${riskLabel[risk.level]} · ${issues.length} point${issues.length > 1 ? 's' : ''} à vérifier`} />
        </Boxes>
        {!ev.available && <FullVersionNote className="mb">Les mots de passe ratés et le blocage d’une adresse sont dans la version complète de Hune.</FullVersionNote>}

        {issues.length > 0 && (
          <Card title="À vérifier" flush className="mb">
            <ul className="items">
              {issues.map((i) => (
                <li key={i.text} className={`accent-${i.level}`}>
                  <div className="item-act">
                    <div><b>{i.text}</b>{i.fix && <div className="muted small">{i.fix}</div>}</div>
                    <ActionButton action={i.action} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <div className="grid-2">
          <Card anchor="protection" title="Protection" flush>
            <ul className="items">
              {r.protection.antivirus.length > 0 && (
                <li><div className="item-top"><b>Antivirus</b><span className="muted small">{r.protection.antivirus.join(', ')}</span></div></li>
              )}
              {r.protection.antivirusLeftovers?.length > 0 && (
                <li>
                  <div className="item-top"><span>Restes de désinstallation</span><span className="muted small">{r.protection.antivirusLeftovers.join(', ')}</span></div>
                  <div className="muted small">Déjà désinstallé, sans danger.</div>
                </li>
              )}
              {r.protection.antivirus.some((a) => /defender/i.test(a)) && (
                <>
                  <li><div className="item-top">{yesNo(r.protection.defenderEnabled, 'Microsoft Defender actif', 'Microsoft Defender inactif')}</div></li>
                  <li><div className="item-top">{yesNo(r.protection.realTime, 'Protection permanente active', 'Protection permanente coupée')}</div></li>
                  <li>
                    <div className="item-top"><span>Liste des virus <Help term="definitions" /></span><span className="mono muted small">{r.protection.signatureVersion || '—'}</span></div>
                    <div className="muted small">
                      {r.protection.signatureUpdated ? `mises à jour ${timeAgo(r.protection.signatureUpdated)}` : 'date inconnue'}
                      {r.protection.quickScanAgeDays >= 0 && ` · analyse rapide il y a ${r.protection.quickScanAgeDays} j`}
                      {r.protection.threatsDetected >= 0 && agree(r.protection.threatsDetected, ` · ${r.protection.threatsDetected} menace(s) trouvée(s) au total`)}
                      {r.protection.threatsActive > 0 && `, dont ${r.protection.threatsActive} active(s)`}
                    </div>
                  </li>
                </>
              )}
              {r.protection.firewallAvailable ? (
                <li>
                  <div className="item-top"><span>Pare-feu <Help term="firewall" /></span><span className="muted small">{fwOn}/{r.protection.firewall.length} actifs</span></div>
                  <div className="fw-list">
                    {r.protection.firewall.map((f) => <StatusDot key={f.profile} status={f.enabled ? 'ok' : 'critical'} label={<span className="small">{f.profile}</span>} />)}
                  </div>
                </li>
              ) : <li className="muted small">État du pare-feu indisponible.</li>}
            </ul>
          </Card>

          <div className="stack">
            <AlertsCard />

            <Card title="Machines surveillées" flush>
              <ul className="items">
                {machines.map((m) => (
                  <li key={m.id}>
                    <div className="item-top">
                      <StatusDot status={m.online ? 'ok' : 'critical'} label={<b>{m.name}</b>} />
                      <span className="mono muted small">{m.ip}</span>
                    </div>
                    <div className="muted small">{m.os} · {formatUptime(m.uptimeSeconds)}</div>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </>
    ),
    activity: (
      <div className="stack">
        <DetectionCard r={r} />
        <Card
          anchor="journal" title={`Ce qui s’est passé${ev.available ? ` · ${ev.hours} h` : ''}`}
          help="journal"
          flush
          action={ev.available && (
            <div className="segmented" role="group" aria-label="Filtrer par gravité">
              {filters.map((f) => (
                <button key={f.value} type="button" className={filter === f.value ? 'is-active' : ''} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>{f.label}</button>
              ))}
            </div>
          )}
        >
          {ev.available
            ? <EventList events={shown.slice(0, 60)} empty={`Aucun événement de ce type ces dernières ${ev.hours} h.`} />
            : (
              <div className="empty">
                <p className="muted">{ev.reason}</p>
                {r.canElevate && <ElevateButton />}
              </div>
            )}
        </Card>
        <BlockedCard />
        <HistoryCard machineId={r.machineId} />
      </div>
    ),
    details: (
      <>
        <div className="grid-2">
          <Card anchor="connections" title="Programmes connectés" help="connections" action={<span className="mono muted">{r.connections.length} · {internet} Internet</span>} flush>
            {groups.length === 0 ? <p className="empty muted">Aucune connexion vers une autre machine.</p> : (
              <div className="table-wrap">
                <table className="compact pad">
                  <thead><tr><th>Programme</th><th>Nombre</th><th>Vers</th></tr></thead>
                  <tbody>
                    {groups.slice(0, 25).map((g) => (
                      <tr key={g.process}>
                        <td><b>{g.process}</b></td>
                        <td className="mono">{g.total}{g.internet < g.total && <span className="muted"> ({g.total - g.internet} local)</span>}</td>
                        <td className="mono muted small">{g.remotes.slice(0, 2).join(', ')}{g.remotes.length > 2 && ` +${g.remotes.length - 2}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card anchor="ports" title="Ports ouverts" help="ports" action={<span className="mono muted">{exposed.length} visibles du réseau</span>} flush>
            <div className="table-wrap">
              <table className="compact pad">
                <thead><tr><th>Port</th><th>Programme</th><th>Accès</th></tr></thead>
                <tbody>
                  {r.listening.map((l) => (
                    <tr key={`${l.port}-${l.pid}`}>
                      <td className="mono">{l.port}</td>
                      <td>{l.process}</td>
                      <td>{l.exposed ? <span className="tag tag-warn">réseau</span> : <span className="tag">ce PC</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
        <Card title="Services suivis" help="services" className="mt" action={r.services.available && <span className="mono muted">{r.services.running} actifs / {r.services.total}</span>} flush>
          {r.services.items.length === 0 ? <p className="empty muted">Aucun service suivi.</p> : (
            <ul className="items">
              {r.services.items.map((s) => {
                const okState = s.expected === '' || (s.expected === 'running' ? s.state === 'running' : s.state !== 'running')
                return (
                  <li key={s.name}>
                    <div className="item-top">
                      <StatusDot status={s.state === 'failed' ? 'critical' : okState ? 'ok' : 'warning'} label={<b>{s.displayName || s.name}</b>} />
                      <span className="muted small">{stateLabel(s.state)}</span>
                    </div>
                    <div className="muted small mono">{s.name}{s.startMode && ` · ${s.startMode}`}</div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </>
    ),
  }
}
