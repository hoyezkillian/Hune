import { useState, type ReactNode } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { IconPencil } from '../../components/icons'
import { PageHero, StatusDot } from '../../components/ui'
import { useHome, useSecurity, useSystem, useTwitch, useUpdate } from '../../core/api'
import { ActionsProvider } from '../actions/ActionsProvider'
import { BriefCard } from '../brief/BriefCard'
import { ModesWidget } from '../modes/ModesWidget'
import { ScamCard } from '../security/ScamCard'
import { findIssues } from '../security/issues'
import { findAttention } from './attention'
import { CustomizePanel } from './CustomizePanel'
import { GettingStarted } from './GettingStarted'
import { loadLayout, saveLayout, toggleWidget, type Placed, type WidgetId } from './layout'
import { networkArt } from './networkArt'
import { AlertsWidget, BackupsWidget, DisksWidget, GamingWidget, LiveWidget, MachinesWidget, RiskWidget, ShortcutsWidget, TodoWidget } from './Widgets'

export function OverviewPage() {
  const { machines, metrics, error } = useSystem()
  const { reports } = useSecurity()
  const reportList = Object.values(reports)
  const alerts = reportList
    .flatMap((r) => r.events.items)
    .filter((e) => e.severity !== 'ok')
    .sort((a, b) => b.time.localeCompare(a.time))
  const issues = reportList.flatMap((r) => findIssues(r).map((i) => ({ ...i, machine: r.machineId })))
  const home = useHome(30_000)
  const twitch = useTwitch()
  const update = useUpdate()
  const [now] = useState(() => new Date()) // heure d'ouverture de la page : assez précis pour « dans les 24 h »
  const todo = findAttention({ machines, metrics, issues, home: home.data, twitch: twitch.data, update: update.data, now })
  const problems = todo.filter((t) => t.level !== 'ok').length
  const logClosed = reportList.find((r) => !r.events.available)

  const [layout, setLayout] = useState<Placed[]>(loadLayout)
  const [editing, setEditing] = useState(false)
  const change = (next: Placed[]) => {
    setLayout(next)
    saveLayout(next)
  }

  const render: Record<WidgetId, () => ReactNode> = {
    start: () => <GettingStarted onHide={() => change(toggleWidget(layout, 'start'))} />,
    brief: () => <BriefCard />,
    modes: () => <ModesWidget />,
    machines: () => <MachinesWidget machines={machines} metrics={metrics} />,
    risk: () => <RiskWidget reports={reportList} machines={machines} />,
    disks: () => <DisksWidget machines={machines} metrics={metrics} />,
    alerts: () => <AlertsWidget alerts={alerts} closedReason={logClosed?.events.reason} />,
    todo: () => <TodoWidget todo={todo} />,
    scam: () => <ScamCard />,
    live: () => <LiveWidget twitch={twitch.data} now={now} />,
    gaming: () => <GamingWidget now={now} />,
    backups: () => <BackupsWidget home={home.data} />,
    shortcuts: () => <ShortcutsWidget />,
  }

  return (
    <ActionsProvider onDone={home.reload}>
      <AsciiBackdrop art={networkArt} />
      <PageHero
        path="overview"
        title="Vue d’ensemble"
        intro="Tout ce qui compte, sur une seule page."
        aside={
          <>
            <span className={`pill ${problems ? 'is-critical' : ''}`}>
              <StatusDot status={problems ? 'critical' : 'ok'} />
              {problems ? `${problems} point${problems > 1 ? 's' : ''} à vérifier` : 'Tout va bien'}
            </span>
            <button type="button" className={`button button-sm ${editing ? 'button-primary' : ''}`} aria-expanded={editing} data-opens="customize" onClick={() => setEditing((e) => !e)}>
              <IconPencil /> {editing ? 'Terminé' : 'Personnaliser'}
            </button>
          </>
        }
      />
      <AgentError error={error} />
      {editing && <CustomizePanel layout={layout} onChange={change} onDone={() => setEditing(false)} />}

      {layout.length === 0 ? (
        <section className="card overview-empty">
          <pre aria-hidden>{String.raw`  .-----------------.
  |                 |
  |   (  vide  )    |
  |                 |
  '-----------------'`}</pre>
          <p>Ta vue d’ensemble est vide. Ajoute les widgets qui t’intéressent.</p>
          <button type="button" className="button button-primary" onClick={() => setEditing(true)}>Choisir mes widgets</button>
        </section>
      ) : (
        <div className="widgets">
          {layout.map((w) => (
            <div key={w.id} className={`widget widget-${w.size} widget-${w.id}`}>{render[w.id]()}</div>
          ))}
        </div>
      )}
    </ActionsProvider>
  )
}
