import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { addStreamIdea, deleteStreamIdea, isLive, setStreamIdeaStatus } from '../../core/api'
import type { IdeaStatus, StreamIdea } from '../../core/types'

const label: Record<IdeaStatus, string> = { idea: 'idée', planned: 'prévue', done: 'faite' }
const next: Record<IdeaStatus, IdeaStatus> = { idea: 'planned', planned: 'done', done: 'idea' }

/** Boîte à idées de streams : idée → prévue → faite */
export function IdeasCard({ ideas, onChange }: { ideas: StreamIdea[]; onChange: () => void }) {
  const [form, setForm] = useState({ title: '', notes: '', tags: '' })
  const [filter, setFilter] = useState<'open' | 'done'>('open')
  const { busy, msg, run } = useAction(onChange)
  const shown = ideas.filter((i) => (filter === 'done' ? i.status === 'done' : i.status !== 'done'))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await addStreamIdea({ title: form.title, notes: form.notes, tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean) })
      setForm({ title: '', notes: '', tags: '' })
    })
  }

  return (
    <Card
      title="Idées de streams"
      anchor="ideas"
      flush
      action={
        <div className="segmented" role="group" aria-label="Filtre">
          <button type="button" className={filter === 'open' ? 'is-active' : ''} aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>À faire</button>
          <button type="button" className={filter === 'done' ? 'is-active' : ''} aria-pressed={filter === 'done'} onClick={() => setFilter('done')}>Faites</button>
        </div>
      }
    >
      {isLive && filter === 'open' && (
        <form className="idea-form" onSubmit={submit}>
          <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Nouvelle idée…" maxLength={140} aria-label="Idée" />
          <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="tags, séparés, par virgule" aria-label="Tags" />
          <button type="submit" className="button button-primary button-sm" disabled={busy || !form.title.trim()}>Ajouter</button>
        </form>
      )}
      {shown.length === 0 ? <p className="empty muted">{filter === 'done' ? 'Aucune idée réalisée pour l’instant.' : 'Aucune idée en attente.'}</p> : (
        <ul className="items">
          {shown.map((i) => (
            <li key={i.id} className={i.status === 'planned' ? 'accent-ok' : ''}>
              <div className="item-top">
                <b>{i.title}</b>
                <span className="tag">{label[i.status]}</span>
              </div>
              {(i.notes || i.tags.length > 0) && <span className="muted small">{i.notes}{i.notes && i.tags.length > 0 && ' · '}{i.tags.map((t) => `#${t}`).join(' ')}</span>}
              {isLive && (
                <div className="row-buttons">
                  <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => setStreamIdeaStatus(i.id, next[i.status]))}>→ {label[next[i.status]]}</button>
                  <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => deleteStreamIdea(i.id))}>Supprimer</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && !msg.ok && <p className="small pad accent-text-warn" role="status">{msg.text}</p>}
    </Card>
  )
}
