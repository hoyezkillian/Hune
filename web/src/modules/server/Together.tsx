// « Ensemble » : ton PC et ton serveur côte à côte, avec les mêmes lignes dans le même ordre pour
// les comparer d'un coup d'œil. Affiché seulement s'il y a plus d'une machine.
import { Meter, Sparkline, StatusDot } from '../../components/ui'
import { dec, formatGb, formatRate, formatUptime, pct } from '../../core/format'
import type { Machine, Metrics } from '../../core/types'
import { watchList } from './watch'

export function Together({ machines, metrics, onOpen }: { machines: Machine[]; metrics: Record<string, Metrics>; onOpen: (id: string) => void }) {
  return (
    <div className="together" data-anchor="together">
      {machines.map((mc) => {
        const m = metrics[mc.id]
        const on = mc.online && m
        const todo = watchList(mc)
        return (
          <section key={mc.id} className="card together-one" aria-label={mc.name}>
            <header>
              <div>
                <h2>{mc.name}</h2>
                <p className="muted small">{mc.os}</p>
              </div>
              <StatusDot status={on ? 'ok' : 'warning'} label={on ? `allumé depuis ${formatUptime(mc.uptimeSeconds)}` : 'ne répond pas'} />
            </header>
            {!on ? <p className="together-off muted">Est-il allumé, et sur le même réseau que ce PC ? Hune réessaie tout seul.</p> : (
              <>
                <div className="together-line">
                  <div className="disk-row"><span>Processeur</span><b>{Math.round(m.cpuPercent)} %{m.cpuTemp !== null && <span className="muted"> · {Math.round(m.cpuTemp)} °C</span>}</b></div>
                  <Sparkline values={m.cpuHistory.slice(-60)} height={40} />
                </div>
                <div className="together-line">
                  <div className="disk-row"><span>Mémoire</span><b>{dec(m.ramUsedGb)} / {m.ramTotalGb.toLocaleString('fr-FR')} Go</b></div>
                  <Meter percent={pct(m.ramUsedGb, m.ramTotalGb)} label="Mémoire" />
                </div>
                <div className="together-line">
                  <div className="disk-row"><span>Réseau</span><b>↓ {formatRate(m.netRxBps)} · ↑ {formatRate(m.netTxBps)}</b></div>
                </div>
                <ul className="disks together-line">
                  {m.disks.map((d) => (
                    <li key={d.mount}>
                      <div className="disk-row"><span>Disque <span className="mono">{d.mount}</span></span><b>{formatGb(Math.max(0, d.totalGb - d.usedGb))} libres</b></div>
                      <Meter percent={pct(d.usedGb, d.totalGb)} label={`Disque ${d.mount}`} />
                    </li>
                  ))}
                </ul>
                {todo.length > 0 && (
                  <ul className="together-line together-todo">
                    {todo.map((t) => <li key={t}><StatusDot status="warning" label={t} /></li>)}
                  </ul>
                )}
                <button type="button" className="button button-sm" onClick={() => onOpen(mc.id)}>Voir en détail</button>
              </>
            )}
          </section>
        )
      })}
    </div>
  )
}
