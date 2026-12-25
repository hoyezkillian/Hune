import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { addStreamPlan, deleteStreamPlan, isLive } from '../../core/api'
import type { StreamPlan, TwitchSegment } from '../../core/types'

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

type Row = { key: string; start: string; minutes: number; title: string; game: string; source: 'local' | 'twitch'; id?: string; canceled?: boolean; notes?: string }

/** Planning : tes lives prévus (dans l'agent) + le planning public publié sur Twitch */
export function PlanningCard({ plans, schedule, onChange }: { plans: StreamPlan[]; schedule: TwitchSegment[]; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ start: '', durationMinutes: 180, title: '', game: '', notes: '' })
  const { busy, msg, run } = useAction(onChange)

  const rows: Row[] = [
    ...plans.map((p) => ({ key: `p-${p.id}`, id: p.id, start: p.start, minutes: p.durationMinutes, title: p.title, game: p.game, notes: p.notes, source: 'local' as const })),
    ...schedule.map((s) => ({ key: `s-${s.id}`, start: s.start, minutes: s.end ? (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60_000 : 0, title: s.title, game: s.category, canceled: s.canceled, source: 'twitch' as const })),
  ].sort((a, b) => a.start.localeCompare(b.start))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await addStreamPlan({ ...form, start: new Date(form.start).toISOString() })
      setAdding(false)
      setForm({ start: '', durationMinutes: 180, title: '', game: '', notes: '' })
    }, 'Live ajouté au planning.')
  }

  return (
    <Card anchor="planning" title="Planning des lives" flush action={isLive && <button type="button" className="button button-sm" data-opens="plan-form" onClick={() => setAdding((a) => !a)}>{adding ? 'Annuler' : '+ Prévoir'}</button>}>
      {adding && (
        <form data-anchor="plan-form" className="stack-form bordered" onSubmit={submit}>
          <label>Titre<input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={140} required /></label>
          <div className="form-row">
            <label>Début<input className="input" type="datetime-local" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} required /></label>
            <label>Durée (min)<input className="input" type="number" min={15} max={1440} step={15} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} /></label>
          </div>
          <label>Jeu<input className="input" value={form.game} onChange={(e) => setForm({ ...form, game: e.target.value })} placeholder="ELDEN RING" /></label>
          <label>Notes<input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
          <button type="submit" className="button button-primary button-sm" disabled={busy}>Ajouter</button>
        </form>
      )}
      {rows.length === 0 ? <p className="empty muted">Rien de prévu. Ajoute ton prochain live.</p> : (
        <ul className="items">
          {rows.map((r) => (
            <li key={r.key} className={r.canceled ? 'is-dim' : ''}>
              <div className="item-top">
                <b>{r.title}</b>
                <span className="muted small nowrap">{day(r.start)} · {hour(r.start)}{r.minutes > 0 && ` · ${(Math.round(r.minutes / 60 * 10) / 10).toLocaleString('fr-FR')} h`}</span>
              </div>
              <span className="muted small">
                {r.game || 'jeu non précisé'} · <span className="tag">{r.source === 'twitch' ? 'twitch' : 'perso'}</span>{r.canceled && ' · annulé'}{r.notes && ` · ${r.notes}`}
              </span>
              {r.source === 'local' && isLive && (
                <div className="row-buttons"><button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => deleteStreamPlan(r.id!), 'Retiré du planning.')}>Retirer</button></div>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p className={`small pad ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
    </Card>
  )
}
