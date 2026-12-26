import { mark } from '../../core/format'
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { CardLook } from '../../components/cardLook'
import { IconPencil } from '../../components/icons'
import { PageHero, StatusDot } from '../../components/ui'
import { useHome, useModes, useSecurity, useSystem, useTwitch, useUpdate } from '../../core/api'
import { ActionsProvider } from '../actions/ActionsProvider'
import { BriefCard } from '../brief/BriefCard'
import { modeInfo } from '../modes/modes'
import { ModesWidget } from '../modes/ModesWidget'
import { TidyWidget } from '../tidy/TidyWidget'
import { RemindersCard } from '../reminders/RemindersCard'
import { SavingsCard } from '../savings/SavingsCard'
import { ScamCard } from '../security/ScamCard'
import { findIssues } from '../security/issues'
import { findAttention } from './attention'
import { BlockContext, blockView } from './blockContext'
import { BlockSettings, type PickItem } from './BlockSettings'
import { CustomizeBar } from './CustomizeBar'
import { GettingStarted } from './GettingStarted'
import { catalog, loadBoard, onLayoutApplied, resizeWidget, saveBoard, toggleWidget, type Board, type Placed, type WidgetId } from './layout'
import { networkArt } from './networkArt'
import { ClockWidget, LinksWidget, NoteWidget } from './ownBlocks'
import { shortcuts } from './shortcuts'
import { useWidgetDrag } from './useWidgetDrag'
import { useWidgetResize } from './useWidgetResize'
import { WidgetCorner, WidgetHandle } from './WidgetHandle'
import { AlertsWidget, BackupsWidget, DisksWidget, GamingWidget, LiveWidget, MachinesWidget, readDisks, RiskWidget, ShortcutsWidget, TodoWidget } from './Widgets'

/** Sujets de « À traiter » (topicOf, attention.ts) */
const topics: PickItem[] = [
  { id: 'security', label: 'Security' },
  { id: 'home', label: 'Network et sauvegardes' },
  { id: 'care', label: 'Disques et mémoire' },
  { id: 'stream', label: 'Lives' },
  { id: 'hune', label: 'Nouvelles versions de Hune' },
]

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
  const modes = useModes()
  const [now] = useState(() => new Date()) // heure d'ouverture de la page : assez précis pour « dans les 24 h »
  const todo = findAttention({ machines, metrics, issues, home: home.data, twitch: twitch.data, update: update.data, now })
  const problems = todo.filter((t) => t.level !== 'ok').length
  const logClosed = reportList.find((r) => !r.events.available)

  const [board, setBoard] = useState<Board>(loadBoard)
  const layout = board.widgets
  useEffect(() => onLayoutApplied(() => setBoard(loadBoard())), [])
  // La page d'avant « Personnaliser », pour « Annuler ». null : elle s'affiche normalement.
  const [before, setBefore] = useState<Board | null>(null)
  const [settingsOf, setSettingsOf] = useState<WidgetId | null>(null)
  const editing = before !== null
  const change = useCallback((next: Partial<Board>) => {
    const full = { ...board, ...next }
    setBoard(full)
    saveBoard(full)
  }, [board])
  const place = useCallback((widgets: Placed[]) => change({ widgets }), [change])
  const preview = useCallback((widgets: Placed[]) => setBoard((b) => ({ ...b, widgets })), [])
  const { gridRef, dragging, base, startDrag, wasDragged } = useWidgetDrag({ layout, editing, preview, commit: place })
  const { resizing, startResize } = useWidgetResize({ gridRef, layout, preview, commit: place })
  // Pendant un glisser, les blocs gardent leur place dans le HTML et bougent avec la propriété CSS
  // « order » : le navigateur ne perd ni le doigt ni la souris en route.
  const placed = base ? [...base, ...layout.filter((w) => !base.some((b) => b.id === w.id))] : layout

  const add = (id: WidgetId) => {
    place(toggleWidget(layout, id))
    requestAnimationFrame(() => gridRef.current?.querySelector(`[data-widget="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }

  const render: Record<WidgetId, () => ReactNode> = {
    start: () => <GettingStarted onHide={() => place(toggleWidget(layout, 'start'))} />,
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
    clock: () => <ClockWidget />,
    note: () => <NoteWidget />,
    links: () => <LinksWidget />,
    reminders: () => <RemindersCard />,
  }
  /** Un bloc avec ses réglages (nom, ce qu'il montre) */
  const block = (w: Placed) => {
    const view = blockView(w, board.options[w.id])
    return (
      <BlockContext.Provider value={view}>
        <CardLook.Provider value={view}>{render[w.id]()}</CardLook.Provider>
      </BlockContext.Provider>
    )
  }
  const machineItems = machines.map((m) => ({ id: m.id, label: m.name }))
  const items: Partial<Record<WidgetId, PickItem[]>> = {
    todo: topics,
    machines: machineItems,
    risk: machineItems.filter((m) => reports[m.id]),
    disks: readDisks(machines, metrics).map((d) => ({ id: d.key, label: `${d.mount} · ${d.machine}` })),
    modes: (modes.data?.modes ?? []).map((m) => ({ id: m.id, label: modeInfo[m.id].name })),
    shortcuts: shortcuts.map((x) => ({ id: x.id, label: x.text })),
  }
  const infoOf = (id: WidgetId) => catalog.find((c) => c.id === id)!
  const nameOf = (id: WidgetId) => board.options[id]?.title ?? infoOf(id).name
  const chosen = layout.find((w) => w.id === settingsOf)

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
              <button type="button" className="button button-sm" data-opens="customize" onClick={() => setBefore(board)}>
                <IconPencil /> Personnaliser
              </button>
            )}
          </>
        }
      />
      <AgentError error={error} />
      {editing && (
        <CustomizeBar
          board={board}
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
          <button type="button" className="button button-primary" onClick={() => setBefore(board)}>Choisir mes widgets</button>
        </section>
      ) : (
        <div className="widgets-room" data-space={board.space} data-cols={board.cols || undefined}>
        <div ref={gridRef} className={`widgets ${editing ? 'is-editing' : ''}`}>
          {editing && layout.length === 0 && <p className="widgets-drop muted">Glisse un bloc ici.</p>}
          {placed.map((w) => {
            const index = layout.findIndex((p) => p.id === w.id)
            const size = layout[index] ?? w
            return (
              <div
                key={w.id}
                data-widget={w.id}
                data-rows={size.h}
                data-tint={board.options[w.id]?.tint}
                className={`widget widget-${w.id} ${dragging === w.id ? 'is-dragged' : ''} ${resizing === w.id ? 'is-resized' : ''}`}
                style={{ '--w': size.w, '--h': size.h, ...(base && { order: index, display: index < 0 ? 'none' : undefined }) } as CSSProperties}
                onPointerDown={editing ? (e) => startDrag(e, w.id) : undefined}
                onClick={editing ? (e) => { if (!wasDragged() && !(e.target as HTMLElement).closest('button')) setSettingsOf(w.id) } : undefined}
              >
                {editing && <WidgetHandle widget={w} name={nameOf(w.id)} layout={layout} onChange={place} onSettings={() => setSettingsOf(w.id)} />}
                {/* inert : pendant le rangement, on déplace le bloc sans cliquer sur ce qu'il contient */}
                <div className="widget-body" inert={editing}>{block(w)}</div>
                {editing && <WidgetCorner widget={size} name={nameOf(w.id)} layout={layout} pulled={resizing === w.id} onGrab={(e) => startResize(e, w.id)} onChange={place} />}
              </div>
            )
          })}
        </div>
        </div>
      )}
      {editing && chosen && (
        <BlockSettings
          key={chosen.id}
          info={infoOf(chosen.id)}
          widget={chosen}
          options={board.options[chosen.id] ?? {}}
          items={items[chosen.id] ?? []}
          preview={<div className="widgets" inert><div className={`widget widget-${chosen.id}`} data-tint={board.options[chosen.id]?.tint}><div className="widget-body">{block(chosen)}</div></div></div>}
          onSize={(s) => place(resizeWidget(layout, chosen.id, s))}
          onOptions={(o) => change({ options: { ...board.options, [chosen.id]: o } })}
          onClose={() => setSettingsOf(null)}
        />
      )}
    </ActionsProvider>
  )
}
