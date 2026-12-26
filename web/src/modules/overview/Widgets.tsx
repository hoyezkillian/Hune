// Les widgets de la vue d'ensemble. Chacun est une carte autonome ;
// les données communes (mesures, sécurité, Home, Twitch) sont lues une fois par OverviewPage.
import { useState, type ReactNode } from 'react'
import { IconBolt } from '../../components/icons'
import { Card, Meter, Sparkline, StatusDot } from '../../components/ui'
import { isLive, useGaming } from '../../core/api'
import { formatGb, formatUptime, pct, timeAgo, mark } from '../../core/format'
import type { HomeOverview, Machine, Metrics, SecurityEvent, SecurityReport, TwitchOverview } from '../../core/types'
import { ActionButton } from '../actions/ActionButton'
import { closeAction } from '../actions/actions'
import { useActions } from '../actions/context'
import { duration } from '../gaming/sessions'
import { EventList } from '../security/EventList'
import { topicOf, type Attention } from './attention'
import { useBlock } from './blockContext'
import { shortcuts } from './shortcuts'

/** Petit état vide illustré : un dessin ASCII discret + une phrase + un lien pour agir. */
export function EmptyArt({ art, text, action }: { art: string; text: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-art">
      <pre aria-hidden>{art}</pre>
      <p>{text}</p>
      {action}
    </div>
  )
}

/** Données pas encore reçues (ou première lecture en échec) : on ne conclut rien. */
const Loading = () => <p className="empty muted">Chargement…</p>

/** Tout ce que ce bloc pouvait montrer a été décoché dans ses réglages. */
export const AllHidden = () => <p className="empty muted">Tout est masqué dans ce bloc.</p>

const artCalm = String.raw`  .  *  .
 *  (_)  .
  .  *  .`

// ── Machines ────────────────────────────────────────────────

export function MachinesWidget({ machines, metrics }: { machines: Machine[]; metrics: Record<string, Metrics> }) {
  const block = useBlock()
  const shown = machines.filter((mc) => !block.hides(mc.id))
  if (machines.length > 0 && shown.length === 0) return <Card title="Machines"><AllHidden /></Card>
  return (
    <div className="machines">
      {shown.map((mc) => {
        const m = metrics[mc.id]
        return (
          <Card key={mc.id} title={mc.name} action={<span className="mono muted">{mc.os}</span>}>
            <p className="machine-meta"><StatusDot status={mc.online ? 'ok' : mc.server ? 'warning' : 'critical'} label={mc.online ? `en ligne · ${formatUptime(mc.uptimeSeconds)}` : 'hors ligne'} /></p>
            {m ? (
              <>
                {block.shows('cpu') && <div className="kv"><span>processeur</span><span>{m.cpuPercent} %</span></div>}
                {block.shows('cpu') && block.shows('graph') && <Sparkline values={m.cpuHistory.slice(-40)} height={36} />}
                {block.shows('ram') && (
                  <>
                    <div className="kv"><span>mémoire</span><span>{Math.round(pct(m.ramUsedGb, m.ramTotalGb))} %</span></div>
                    <Meter percent={pct(m.ramUsedGb, m.ramTotalGb)} label="Mémoire" />
                  </>
                )}
              </>
            ) : (
              <EmptyArt art={String.raw` [ x_x ]`} text={mc.server ? 'Il ne répond pas. Est-il allumé, et sur le même réseau ?' : 'Injoignable. Est-elle allumée, avec Hune lancé ?'} />
            )}
          </Card>
        )
      })}
    </div>
  )
}

// ── Sécurité ────────────────────────────────────────────────

const riskLabel = { low: 'Faible', medium: 'Moyen', high: 'Élevé' } as const

export function RiskWidget({ reports, machines }: { reports: SecurityReport[]; machines: Machine[] }) {
  const block = useBlock()
  const shown = reports.filter((r) => !block.hides(r.machineId))
  return (
    <Card title="Score de risque" help="risk" action={<a href="#/security">Security</a>}>
      {reports.length === 0 ? (
        <EmptyArt art={String.raw`  ___
 |o o|
 |___|`} text="Analyse en cours…" />
      ) : shown.length === 0 ? <AllHidden /> : (
        <ul className="risk-list">
          {shown.map((r) => {
            const risk = r.detection.risk
            const name = machines.find((m) => m.id === r.machineId)?.name ?? r.machineId
            const status = risk.level === 'high' ? 'critical' : risk.level === 'medium' ? 'warning' : 'ok'
            return (
              <li key={r.machineId}>
                <div className="risk-row">
                  <span><b>{name}</b> <span className="muted small">risque {riskLabel[risk.level].toLowerCase()}</span></span>
                  <span className={`risk-num tone-${status}`}>{risk.score}<span className="muted small"> / 100</span></span>
                </div>
                <Meter percent={risk.score} label={`Risque ${name}`} />
                {risk.factors[0] && block.shows('reason') && <p className="muted small">{risk.factors[0].text}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

export function AlertsWidget({ alerts, closedReason }: { alerts: SecurityEvent[]; closedReason?: string }) {
  const block = useBlock()
  const shown = block.shows('urgent') ? alerts.filter((a) => a.severity === 'critical') : alerts
  return (
    <Card title="Alertes récentes" action={<a href="#/security">Tout voir</a>} flush>
      {shown.length === 0 && closedReason
        ? <p className="empty muted">{closedReason}</p>
        : shown.length === 0
          ? <EmptyArt art={artCalm} text={alerts.length ? 'Aucune alerte urgente ces dernières 24 h.' : 'Aucune alerte ces dernières 24 h. Tout est calme.'} />
          : <EventList events={shown.slice(0, block.count(3))} empty="" />}
    </Card>
  )
}

/** Au-delà, la carte se replie : la vue d'ensemble doit tenir à l'écran. */
const TODO_MAX = 4

export function TodoWidget({ todo: found }: { todo: Attention[] }) {
  const state = useActions()?.state
  const block = useBlock()
  const todo = found.filter((t) => !block.hides(topicOf(t)))
  const [all, setAll] = useState(false)
  const max = block.count(TODO_MAX)
  const more = todo.length - max
  // Mémoire pleine : on propose de fermer le plus gourmand des programmes qui peuvent l'être.
  const actionOf = (t: Attention) => t.action ?? (state && t.heavy?.map((p) => closeAction(state, p.name)).find(Boolean))
  return (
    <Card title="À traiter" action={more > 0 && <button type="button" className="linkbtn" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Réduire la liste' : `Voir les ${todo.length}`}</button>} flush>
      {todo.length === 0 && found.length > 0 ? <p className="empty muted">Rien dans les sujets choisis pour ce bloc.</p> : todo.length === 0 ? (
        <EmptyArt art={'  \\o/\n   |\n  / \\'} text="Rien à faire, tout est en ordre." />
      ) : (
        <ul className="items">
          {(all ? todo : todo.slice(0, max)).map((t) => (
            <li key={t.where + t.text} className={`accent-${t.level}`}>
              <div className="item-act">
                <div><a href={t.href}><b>{t.text}</b></a> {block.shows('where') && <span className="muted small">{t.where}</span>}</div>
                <ActionButton action={actionOf(t)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ── HUNE Network ────────────────────────────────────────────

/** Tous les disques de toutes les machines */
export const readDisks = (machines: Machine[], metrics: Record<string, Metrics>) =>
  Object.values(metrics).flatMap((m) =>
    m.disks.map((d) => ({ ...d, key: `${m.machineId}:${d.mount}`, machine: machines.find((x) => x.id === m.machineId)?.name ?? m.machineId })),
  )

export function DisksWidget({ machines, metrics }: { machines: Machine[]; metrics: Record<string, Metrics> }) {
  const block = useBlock()
  const rows = readDisks(machines, metrics)
  const shown = rows.filter((d) => !block.hides(d.key))
  if (block.shows('fullest')) shown.sort((a, b) => pct(b.usedGb, b.totalGb) - pct(a.usedGb, a.totalGb))
  return (
    <Card title="Espace disque" action={<a href="#/home">Network</a>}>
      {rows.length === 0 ? (
        <EmptyArt art={String.raw` .----.
 |    |
 '----'`} text="Aucun disque lu pour l’instant." />
      ) : shown.length === 0 ? <AllHidden /> : (
        <ul className="disks">
          {shown.map((d) => {
            const p = pct(d.usedGb, d.totalGb)
            return (
              <li key={d.key}>
                <div className="disk-row"><span><span className="mono">{d.mount}</span>{block.shows('machine') && <> · {d.machine}</>}</span><span>{formatGb(Math.max(0, d.totalGb - d.usedGb))} libres · {Math.round(p)} %</span></div>
                <Meter percent={p} label={`Disque ${d.mount}`} />
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

export function BackupsWidget({ home }: { home: HomeOverview | null }) {
  const block = useBlock()
  const jobs = home?.backups ?? []
  const shown = block.shows('failed') ? jobs.filter((b) => b.lastStatus === 'failed') : jobs
  if (!home) return <Card title="Sauvegardes" action={<a href="#/home">Gérer</a>}><Loading /></Card>
  const label = { '': 'jamais lancée', running: 'en cours', success: 'réussie', failed: 'en échec' } as const
  return (
    <Card title="Sauvegardes" action={<a href="#/home">Gérer</a>} flush>
      {jobs.length === 0 ? (
        <EmptyArt art={String.raw` [###  ]
 [#####]`} text="Tes photos, tes cours, tes projets : Hune peut les copier chaque jour." action={<a className="button button-sm" href="#/home">Créer une sauvegarde</a>} />
      ) : shown.length === 0 ? <p className="empty muted">Aucune sauvegarde en échec.</p> : (
        <ul className="items">
          {shown.map((b) => (
            <li key={b.id} className={`accent-${b.lastStatus === 'failed' ? 'critical' : b.lastStatus === 'success' ? 'ok' : 'warning'}`}>
              <div className="item-top">
                <b>{b.name}</b>
                <span className="muted small">{label[b.lastStatus]}{b.lastRun ? ` · ${timeAgo(b.lastRun)}` : ''}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ── Stream ──────────────────────────────────────────────────

export function LiveWidget({ twitch, now }: { twitch: TwitchOverview | null; now: Date }) {
  const block = useBlock()
  const next = (twitch?.plans ?? [])
    .filter((p) => new Date(p.start).getTime() >= now.getTime())
    .sort((a, b) => a.start.localeCompare(b.start))[0]
  return (
    <Card title="Stream" action={<a href="#/stream">Studio</a>}>
      {!twitch ? <Loading /> : !twitch.configured ? (
        <EmptyArt art={String.raw` ( o )
  |=|`} text="Relie ta chaîne, et suis tes lives d’un coup d’œil." action={<a className="button button-sm" href="#/setup">Brancher Twitch</a>} />
      ) : (
        <>
          {twitch.live ? (
            <p className="live-now-line"><span className="status-dot" aria-hidden /><b>En live</b> : {twitch.live.title} · {twitch.live.viewerCount} spectateurs</p>
          ) : next ? (
            <p>Prochain live : <b>{next.title}</b><br /><span className="muted small cap">{new Date(next.start).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></p>
          ) : (
            <p className="muted">Aucun live prévu. Ajoute-en un dans le planning.</p>
          )}
          {block.shows('stats') && (
            <div className="mini-stats">
              <div><b>{twitch.stats.streams30d}</b><span>lives sur 30 j</span></div>
              <div><b>{Math.round(twitch.stats.hours30d)} h</b><span>de stream</span></div>
              <div><b>{Math.round(twitch.stats.avgViewers30d)}</b><span>spectateurs en moy.</span></div>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

// ── Gaming ──────────────────────────────────────────────────

const days = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']

export function GamingWidget({ now }: { now: Date }) {
  const { data } = useGaming()
  const block = useBlock()
  const stats = data?.sessionStats
  const today = (now.getDay() + 6) % 7
  return (
    <Card title="Semaine de jeu" action={<a href="#/gaming">Gaming</a>}>
      {!stats ? <Loading /> : stats.weekSessions === 0 ? (
        <EmptyArt art={String.raw`  _=_
 (o o)`} text="Lance un jeu : ta partie apparaît ici." />
      ) : (
        <>
          {data?.current && <p className="live-now-line"><span className="status-dot" aria-hidden /><b>En jeu</b> : {data.current.name}</p>}
          {block.shows('chart') && <div className="week-bars" role="img" aria-label={`Temps de jeu par jour : ${stats.daysMinutes.map((m, i) => `${days[i]} ${duration(m)}`).join(', ')}`}>
            {stats.daysMinutes.map((m, i) => (
              <div key={days[i]} className={`week-bar ${i === today ? 'is-today' : ''}`} title={`${days[i]} : ${duration(m)}`}>
                <span className="week-fill" style={{ height: `${(m / Math.max(60, ...stats.daysMinutes)) * 100}%` }} />
                <span className="week-day">{days[i]}</span>
              </div>
            ))}
          </div>}
          <p className="muted small">{duration(stats.weekMinutes)} cette semaine · {stats.weekSessions} partie{mark(stats.weekSessions)}{stats.topGame ? ` · surtout ${stats.topGame}` : ''}</p>
        </>
      )}
    </Card>
  )
}

// ── Raccourcis ──────────────────────────────────────────────

export function ShortcutsWidget() {
  const block = useBlock()
  const shown = shortcuts.filter((s) => !block.hides(s.id))
  return (
    <Card title="Raccourcis" action={<IconBolt />}>
      {shown.length === 0 && <AllHidden />}
      <ul className="quick-links">
        {shown.map((s) => (
          <li key={s.id}><a href={s.href}>{s.icon}<span>{s.text}</span><span aria-hidden className="muted">→</span></a></li>
        ))}
      </ul>
      {!isLive && <p className="widget-hint">Démo : données fictives.</p>}
    </Card>
  )
}
