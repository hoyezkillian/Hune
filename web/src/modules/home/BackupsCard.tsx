import { useState, type FormEvent } from 'react'
import { DemoBadge } from '../../components/AgentStatus'
import { Card, StatusDot } from '../../components/ui'
import { createBackup, deleteBackup, isLive, runBackup } from '../../core/api'
import { agree, dec, timeAgo } from '../../core/format'
import type { BackupJob } from '../../core/types'

const formatSize = (b: number) => (b >= 1024 ** 3 ? `${dec(b / 1024 ** 3)} Go` : b >= 1024 ** 2 ? `${dec(b / 1024 ** 2)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`)
const every = (h: number) => (h === 0 ? 'à la main' : h === 168 ? 'chaque semaine' : h % 168 === 0 ? `toutes les ${h / 168} semaines` : h % 24 === 0 ? (h === 24 ? 'chaque jour' : `tous les ${h / 24} jours`) : `toutes les ${h} h`)
const until = (iso: string) => {
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  if (min <= 1) return 'dans un instant'
  if (min < 60) return `dans ${min} min`
  if (min < 48 * 60) return `dans ${Math.round(min / 60)} h`
  return `dans ${Math.round(min / 1440)} j`
}

/**
 * Sauvegardes réelles : l'agent zippe un dossier vers une destination (disque externe, NAS…),
 * à la main ou à intervalle régulier, et ne garde que les dernières archives.
 */
export function BackupsCard({ jobs, onChange }: { jobs: BackupJob[]; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', source: '', destination: '', everyHours: 24, keep: 7 })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function act(action: () => Promise<unknown>, okText: string) {
    setBusy(true)
    setMsg(null)
    try {
      await action()
      setMsg({ ok: true, text: okText })
      onChange()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    act(async () => {
      await createBackup(form)
      setAdding(false)
      setForm({ name: '', source: '', destination: '', everyHours: 24, keep: 7 })
    }, 'Sauvegarde ajoutée. Lance-la une première fois pour vérifier.')
  }

  return (
    <Card
      anchor="backups" title="Sauvegardes"
      help="backup"
      flush
      action={isLive ? <button type="button" className="button button-sm" data-opens="backup-form" onClick={() => setAdding((a) => !a)}>{adding ? 'Annuler' : '+ Ajouter'}</button> : <DemoBadge />}
    >
      {adding && (
        <form data-anchor="backup-form" className="backup-form" onSubmit={submit}>
          <label>Nom<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Photos" required maxLength={60} /></label>
          <label>Dossier à sauvegarder<input className="input" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="C:\Users\moi\Pictures" required /></label>
          <label>Copier vers<input className="input" value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="E:\Sauvegardes" required /></label>
          <div className="form-row">
            <label>Fréquence
              <select className="input" value={form.everyHours} onChange={(e) => setForm({ ...form, everyHours: Number(e.target.value) })}>
                <option value={0}>À la main</option>
                <option value={6}>Toutes les 6 h</option>
                <option value={24}>Chaque jour</option>
                <option value={168}>Chaque semaine</option>
              </select>
            </label>
            <label>Copies gardées<input className="input" type="number" min={1} max={100} value={form.keep} onChange={(e) => setForm({ ...form, keep: Number(e.target.value) })} /></label>
          </div>
          <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
        </form>
      )}
      {jobs.length === 0 && !adding ? (
        <p className="empty muted">Tes photos, tes cours, tes projets : Hune peut les copier tout seul chaque jour.</p>
      ) : (
        <ul className="items">
          {jobs.map((j) => {
            const status = j.lastStatus === 'failed' ? 'critical' : j.lastStatus === 'success' ? 'ok' : 'warning'
            const label = j.lastStatus === 'running' ? 'en cours…' : j.lastStatus === 'success' ? 'réussie' : j.lastStatus === 'failed' ? 'échouée' : 'jamais lancée'
            return (
              <li key={j.id} className={`accent-${status}`}>
                <div className="item-top">
                  <StatusDot status={status} label={<b>{j.name}</b>} />
                  <span className="muted small">{label}{j.lastRun && ` · ${timeAgo(j.lastRun)}`}</span>
                </div>
                <span className="muted small mono" title={`${j.source} → ${j.destination}`}>{j.source} → {j.destination}</span>
                <span className="muted small">
                  {every(j.everyHours)} · {j.keep} copies gardées
                  {j.lastStatus === 'success' && ` · ${formatSize(j.lastSizeBytes)}`}
                  {j.nextRun && j.lastStatus !== 'running' && ` · prochaine ${until(j.nextRun)}`}
                  {j.lastSkipped > 0 && agree(j.lastSkipped, ` · ${j.lastSkipped} fichier(s) non copié(s)`)}
                </span>
                {j.lastError && <span className="small accent-text-warn">{j.lastError}</span>}
                {isLive && (
                  <div className="row-buttons">
                    <button type="button" className="button button-sm" disabled={busy || j.lastStatus === 'running'} onClick={() => act(() => runBackup(j.id), `« ${j.name} » lancée.`)}>Lancer</button>
                    <button type="button" className="button button-sm" disabled={busy} onClick={() => act(() => deleteBackup(j.id), `« ${j.name} » retirée (les copies restent sur le disque).`)}>Retirer</button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {msg && <p className={`small pad ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
    </Card>
  )
}
