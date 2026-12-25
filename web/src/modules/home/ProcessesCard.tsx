import { dec } from '../../core/format'
import { useState } from 'react'
import { Card } from '../../components/ui'
import type { Proc } from '../../core/types'

const formatMb = (mb: number) => (mb >= 1024 ? `${dec(mb / 1024)} Go` : `${Math.round(mb)} Mo`)

/** Programmes les plus gourmands, regroupés par nom (comme le Gestionnaire des tâches) */
export function ProcessesCard({ byCpu, byRam }: { byCpu: Proc[]; byRam: Proc[] }) {
  const [sort, setSort] = useState<'cpu' | 'ram'>('cpu')
  const list = sort === 'cpu' ? byCpu : byRam
  const max = Math.max(1, ...list.map((p) => (sort === 'cpu' ? p.cpuPercent : p.ramMb)))
  return (
    <Card
      anchor="processes" title="Ce qui ralentit ton PC"
      flush
      action={
        <div className="segmented" role="group" aria-label="Trier par">
          <button type="button" className={sort === 'cpu' ? 'is-active' : ''} aria-pressed={sort === 'cpu'} onClick={() => setSort('cpu')}>Processeur</button>
          <button type="button" className={sort === 'ram' ? 'is-active' : ''} aria-pressed={sort === 'ram'} onClick={() => setSort('ram')}>Mémoire</button>
        </div>
      }
    >
      {list.length === 0 ? <p className="empty muted">Premier relevé en cours…</p> : (
        <ul className="items procs">
          {list.map((p) => {
            const v = sort === 'cpu' ? p.cpuPercent : p.ramMb
            return (
              <li key={p.name}>
                <div className="item-top">
                  <span className="mono" title={p.name}>{p.name}{p.count > 1 && <span className="muted"> ×{p.count}</span>}</span>
                  <span className="small"><b>{dec(p.cpuPercent)} %</b> <span className="muted">· {formatMb(p.ramMb)}</span></span>
                </div>
                <div className="proc-bar" aria-hidden><span style={{ width: `${(v / max) * 100}%` }} /></div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
