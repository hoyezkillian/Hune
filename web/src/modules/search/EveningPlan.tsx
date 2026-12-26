// Le planning de la soirée, à corriger avant de dire oui : une ligne par moment, son heure, une croix.
import { useEffect, useState } from 'react'
import { IconPlus } from '../../components/icons'
import { useNow } from '../../components/useNow'
import type { EveningJob } from './asks'
import { inOrder, momentOf } from './evening'
import './evening.css'

let last = 0
const row = (at: string, text: string) => ({ id: ++last, at, text })

export function EveningPlan({ job, busy, onChange }: { job: EveningJob; busy: boolean; onChange: (job: EveningJob, ready: boolean) => void }) {
  const [rows, setRows] = useState(() => job.steps.map((s) => row(s.at, s.text)))
  const [remind, setRemind] = useState(false)
  const steps = inOrder(rows.map(({ at, text }) => ({ at, text })))
  const now = useNow(30_000)
  const ahead = steps.some((s) => +momentOf(job.day, s.at) > +now)
  useEffect(() => onChange({ ...job, steps, remind: remind && ahead }, steps.length > 0))
  const edit = (id: number, patch: { at?: string; text?: string }) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  return (
    <fieldset className="evening-plan" disabled={busy}>
      <legend className="evening-date">{job.date}</legend>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <input type="time" className="input" aria-label="Heure" value={r.at} onChange={(e) => edit(r.id, { at: e.target.value })} />
            <input className="input" aria-label="Quoi faire" placeholder="Quoi faire ?" maxLength={80} value={r.text} onChange={(e) => edit(r.id, { text: e.target.value })} />
            <button type="button" className="evening-remove" aria-label={`Retirer « ${r.text} »`} title="Retirer" onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}>×</button>
          </li>
        ))}
      </ul>
      <div className="evening-foot">
        <button type="button" className="button button-sm" onClick={() => setRows((l) => [...l, row(l.at(-1)?.at ?? '20:00', '')])}><IconPlus />Ajouter</button>
        {ahead && <label className="check small"><input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} /> Me prévenir à chaque étape</label>}
      </div>
      <p className="muted small">Change ce que tu veux. Je le garde dans ton pense-bête, sur la vue d’ensemble.</p>
    </fieldset>
  )
}
