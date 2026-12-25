import { mark } from '../../core/format'
import { useEffect, useState, type ReactNode } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { IconPencil } from '../../components/icons'
import { PageHero, StatusDot } from '../../components/ui'
import { useHome, useSecurity, useSystem, useTwitch, useUpdate } from '../../core/api'
import { ActionsProvider } from '../actions/ActionsProvider'
import { BriefCard } from '../brief/BriefCard'
import { ModesWidget } from '../modes/ModesWidget'
import { TidyWidget } from '../tidy/TidyWidget'
import { SavingsCard } from '../savings/SavingsCard'
import { ScamCard } from '../security/ScamCard'
import { findIssues } from '../security/issues'
import { findAttention } from './attention'
import { CustomizeBar } from './CustomizeBar'
import { GettingStarted } from './GettingStarted'
import { catalog, loadLayout, onLayoutApplied, saveLayout, toggleWidget, type Placed, type WidgetId } from './layout'
import { networkArt } from './networkArt'
import { useWidgetDrag } from './useWidgetDrag'
import { WidgetHandle } from './WidgetHandle'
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
  useEffect(() => onLayoutApplied(() => setLayout(loadLayout())), [])
  // Rangement d'avant « Personnaliser », pour « Annuler ». null : la page s'affiche normalement.
  const [before, setBefore] = useState<Placed[] | null>(null)
  const editing = before !== null
  const change = (next: Placed[]) => {
    setLayout(next)
    saveLayout(next)
  }
  const { gridRef, dragging, base, startDrag, wasDragged } = useWidgetDrag({ layout, editing, preview: setLayout, commit: change })
  // Pendant un glisser, les blocs gardent leur place dans le HTML et bougent avec la propriété CSS
  // « order » : le navigateur ne perd ni le doigt ni la souris en route.
  const placed = base ? [...base, ...layout.filter((w) => !base.some((b) => b.id === w.id))] : layout

  const add = (id: WidgetId) => {
    change(toggleWidget(layout, id))
    requestAnimationFrame(() => gridRef.current?.querySelector(`[data-widget="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }

  const render: Record<WidgetId, () => ReactNode> = {
    start: () => <GettingStarted onHide={() => change(toggleWidget(layout, 'start'))} />,
    brief: () => <BriefCard />,
    tidy: () => <TidyWidget />,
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
    savings: () => <SavingsCard />,
  }

  return (
    <ActionsProvider onDone={home.reload}>
      <AsciiBackdrop art={networkArt} />
      <PageHero
        title="Vue d’ensemble"
        intro="Un coup d’œil, et tu sais où tu en es."
        aside={
          <>
            <span className={`pill ${problems ? 'is-critical' : ''}`}>
              <StatusDot status={problems ? 'critical' : 'ok'} />
              {problems ? `${problems} point${mark(problems)} à vérifier` : 'Tout va bien'}
            </span>
            {!editing && (
              <button type="button" className="button button-sm" data-opens="customize" onClick={() => setBefore(layout)}>
                <IconPencil /> Personnaliser
              </button>
            )}
          </>
        }
      />
      <AgentError error={error} />
      {editing && (
        <CustomizeBar
          hidden={catalog.filter((c) => !(base ?? layout).some((p) => p.id === c.id))}
          dragging={dragging}
          onGrab={startDrag}
          onAdd={(id) => { if (!wasDragged()) add(id) }}
          onChange={change}
          onCancel={() => { change(before); setBefore(null) }}
          onDone={() => setBefore(null)}
        />
      )}

      {layout.length === 0 && !editing ? (
        <section className="card overview-empty">
          <pre aria-hidden>{String.raw`  .-----------------.
  |                 |
  |   (  vide  )    |
  |                 |
  '-----------------'`}</pre>
          <p>Cette page est à toi. Ajoute ce que tu veux voir en premier.</p>
          <button type="button" className="button button-primary" onClick={() => setBefore(layout)}>Choisir mes widgets</button>
        </section>
      ) : (
        <div className="widgets-room">
        <div ref={gridRef} className={`widgets ${editing ? 'is-editing' : ''}`}>
          {editing && layout.length === 0 && <p className="widgets-drop muted">Glisse un bloc ici.</p>}
          {placed.map((w) => {
            const index = layout.findIndex((p) => p.id === w.id)
            return (
              <div
                key={w.id}
                data-widget={w.id}
                className={`widget widget-${w.size} widget-${w.id} ${dragging === w.id ? 'is-dragged' : ''}`}
                style={base ? { order: index, display: index < 0 ? 'none' : undefined } : undefined}
                onPointerDown={editing ? (e) => startDrag(e, w.id) : undefined}
              >
                {editing && <WidgetHandle widget={w} layout={layout} onChange={change} />}
                {/* inert : pendant le rangement, on déplace le bloc sans cliquer sur ce qu'il contient */}
                <div className="widget-body" inert={editing}>{render[w.id]()}</div>
              </div>
            )
          })}
        </div>
        </div>
      )}
    </ActionsProvider>
  )
}
