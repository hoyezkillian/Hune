import { useState } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Chart, CoreGrid } from '../../components/Chart'
import { Fold } from '../../components/Help'
import { Boxes, Card, Meter, PageHero, Stat, StatusDot } from '../../components/ui'
import { useHardware, useHome, useSecurity, useSystem } from '../../core/api'
import { dec, formatGb, formatRate, formatUptime, levelFor, mark, niceCeilBytes, pct } from '../../core/format'
import { Together } from '../server/Together'
import { watchList } from '../server/watch'
import { BackupsCard } from './BackupsCard'
import { ProcessesCard } from './ProcessesCard'
import { HardwareCard } from './HardwareCard'
import { rackArt } from './rackArt'

const percent = (v: number) => `${Math.round(v)} %`

export function HomePage() {
  const { machines: allMachines, metrics, error, loading } = useSystem()
  const hardware = useHardware()
  const { reports } = useSecurity(15_000)
  const machines = allMachines.filter((mc) => metrics[mc.id])
  const [selected, setSelected] = useState<string | null>(null)
  const machine = machines.find((mc) => mc.id === selected) ?? machines[0]
  const home = useHome()
  // Un serveur relié : les deux machines côte à côte d'abord, le détail de chacune en un clic.
  const pair = allMachines.length > 1
  const together = pair && !machines.some((mc) => mc.id === selected)
  const mine = machines.find((mc) => !mc.server)?.id

  if (!machine) {
    return (
      <>
        <AsciiBackdrop art={rackArt} />
        <PageHero title="HUNE Network" />
        <AgentError error={error} />
        {loading && <p className="empty">Chargement…</p>}
      </>
    )
  }

  const m = metrics[machine.id]
  const hw = hardware[machine.id]
  const todo = watchList(machine)
  const ramPct = pct(m.ramUsedGb, m.ramTotalGb)
  const step = m.intervalSeconds || 2
  const services = reports[machine.id]?.services
  const netMax = niceCeilBytes(Math.max(1024, ...m.netRxHistory, ...m.netTxHistory))
  const ioMax = niceCeilBytes(Math.max(1024, ...m.diskReadHistory, ...m.diskWriteHistory))

  return (
    <>
      {/* les LED de la baie clignotent plus vite quand le CPU travaille */}
      <AsciiBackdrop art={rackArt} speed={0.5 + m.cpuPercent / 40} />
      <PageHero
        title="HUNE Network"
        intro="Vois ce que ton PC a dans le ventre, et mets tes dossiers à l’abri."
        aside={
          pair ? (
            <div className="segmented" role="group" aria-label="Machine">
              <button type="button" data-opens="together" className={together ? 'is-active' : ''} aria-pressed={together} onClick={() => setSelected(null)}>Ensemble</button>
              {machines.map((mc) => (
                <button key={mc.id} type="button" data-opens={mc.id === mine ? 'processes disks memory bandwidth hardware backups' : undefined}
                  className={!together && mc.id === machine.id ? 'is-active' : ''} aria-pressed={!together && mc.id === machine.id} onClick={() => setSelected(mc.id)}>
                  {mc.name}
                </button>
              ))}
            </div>
          ) : (
            <span className="pill"><StatusDot status="ok" />{machine.name}</span>
          )
        }
      />
      <AgentError error={error} />

      {together ? <Together machines={allMachines} metrics={metrics} onOpen={setSelected} /> : <>
      <Boxes>
        <Stat label="Processeur" help="cpu" value={`${m.cpuPercent} %`} status={levelFor(m.cpuPercent)} sub={m.cpuTemp !== null ? `environ ${Math.round(m.cpuTemp)} °C` : hw ? `${hw.cpu.cores} cœurs` : undefined} />
        <Stat label="Mémoire" help="ram" value={`${dec(m.ramUsedGb)} / ${m.ramTotalGb.toLocaleString('fr-FR')} Go`} status={levelFor(ramPct)} sub={`${Math.round(ramPct)} % utilisés`} />
        <Stat label="Allumé depuis" value={formatUptime(machine.uptimeSeconds)} sub={machine.os} />
        <Stat label="Tâches en cours" help="tasks" value={m.processes} />
      </Boxes>
      {todo.length > 0 && (
        <Card title="À surveiller" className="mb" flush>
          <ul className="items">{todo.map((t) => <li key={t} className="accent-warning">{t}</li>)}</ul>
        </Card>
      )}

      <Card title="Processeur" help="cpu" action={<span className="mono muted">{Math.round(((m.cpuHistory.length - 1) * step) / 60) || 1} min</span>}>
        <Chart series={[{ label: 'CPU', values: m.cpuHistory }]} max={100} format={percent} intervalSeconds={step} height={170} />
        <CoreGrid values={m.cpuPerCore} />
      </Card>

      <div className="grid-2 mt">
        <Card anchor="memory" title="Mémoire" help="ram" action={<span className="mono muted">{dec(m.ramUsedGb)} / {m.ramTotalGb.toLocaleString('fr-FR')} Go</span>}>
          <p className="kv-row">
            <span>libre <b>{dec(m.ramTotalGb - m.ramUsedGb)} Go</b></span>
          </p>
          <Chart series={[{ label: 'RAM', values: m.ramHistory }]} max={100} format={percent} intervalSeconds={step} height={110} ticks={2} />
        </Card>
        <Card anchor="disks" title="Espace disque">
          <ul className="disks">
            {m.disks.map((d) => {
              const p = pct(d.usedGb, d.totalGb)
              return (
                <li key={d.mount}>
                  <div className="disk-row"><span className="mono">{d.mount} <span className="muted">{d.fs}</span></span><span>{formatGb(d.usedGb)} / {formatGb(d.totalGb)} · {Math.round(p)} %</span></div>
                  <Meter percent={p} label={`Disque ${d.mount}`} />
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      {/* Programmes et sauvegardes : ceux de ce PC, jamais montrés sous le nom du serveur */}
      {!machine.server && <div className="grid-2 mt">
        <ProcessesCard byCpu={home.data?.processes.byCpu ?? []} byRam={home.data?.processes.byRam ?? []} />
        <BackupsCard jobs={home.data?.backups ?? []} onChange={home.reload} />
      </div>}

      <Fold id="home" title="Détails techniques" hint="Réseau, activité des disques, composants, services.">
        <div className="grid-2">
          <Card anchor="bandwidth" title="Réseau" help="network" action={<span className="mono muted">↓ {formatRate(m.netRxBps)} · ↑ {formatRate(m.netTxBps)}</span>}>
            <Chart
              series={[{ label: 'reçu', values: m.netRxHistory }, { label: 'envoyé', values: m.netTxHistory, tone: 'alt' }]}
              max={netMax}
              format={formatRate}
              intervalSeconds={step}
              height={130}
              ticks={2}
            />
          </Card>
          <Card title="Activité des disques" help="diskActivity" action={<span className="mono muted">lu {formatRate(m.diskReadBps)} · écrit {formatRate(m.diskWriteBps)}</span>}>
            <Chart
              series={[{ label: 'lecture', values: m.diskReadHistory }, { label: 'écriture', values: m.diskWriteHistory, tone: 'alt' }]}
              max={ioMax}
              format={formatRate}
              intervalSeconds={step}
              height={130}
              ticks={2}
            />
          </Card>
        </div>
        {(hw || !machine.server) && <HardwareCard hw={hw} />}
        {(services || !machine.server) && <div className="grid-2 mt">
          <Card title="Services" help="services" action={services?.available && <a href="#/security">{services.running} actif{mark(services.running)} / {services.total}</a>} flush>
            {!services || services.items.length === 0 ? <p className="empty muted">Aucun service suivi sur cette machine.</p> : (
              <ul className="items">
                {services.items.map((s) => {
                  const okState = s.expected === '' || (s.expected === 'running' ? s.state === 'running' : s.state !== 'running')
                  return (
                    <li key={s.name}>
                      <div className="item-top">
                        <StatusDot status={s.state === 'failed' ? 'critical' : okState ? 'ok' : 'warning'} label={<b>{s.displayName || s.name}</b>} />
                        <span className="muted small">{s.state === 'running' ? 'actif' : s.state === 'failed' ? 'en échec' : 'arrêté'}</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
          {!machine.server && <Card title="Hune te prévient si…" flush>
            {home.data ? (
              <ul className="items">
                <li><div className="item-top"><b>Processeur</b><span className="muted small">plus de {home.data.thresholds.cpu} % pendant {home.data.thresholds.sustainedMinutes} min</span></div></li>
                <li><div className="item-top"><b>Mémoire</b><span className="muted small">plus de {home.data.thresholds.ram} % pendant {home.data.thresholds.sustainedMinutes} min</span></div></li>
                <li><div className="item-top"><b>Disques</b><span className="muted small">plein à {home.data.thresholds.diskWarning} %, puis {home.data.thresholds.diskCritical} %</span></div></li>
                <li><div className="item-top"><b>Sauvegardes</b><span className="muted small">dès qu’une copie échoue</span></div></li>
              </ul>
            ) : <p className="empty muted">Lecture des réglages…</p>}
            <p className="muted small pad-x">Aussi sur Discord : <a href="#/security">régler les alertes</a>.</p>
          </Card>}
        </div>}
      </Fold>
      </>}
    </>
  )
}
