import { mark } from '../../core/format'
import { useState } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { getLooseDownloads, sortDownloads, undoSort } from '../../core/api'
import type { DownloadFamily, SortResult } from '../../core/types'
import { fileSize } from './files'

const files = (n: number) => `${n} fichier${mark(n)}`
const report = (r: SortResult, done: string) => `${files(r.moved)} ${done}${mark(r.moved)}.${r.skipped ? ` ${files(r.skipped)} encore ouvert${mark(r.skipped)}, laissé${mark(r.skipped)} en place.` : ''}`

/** Ranger le dossier Téléchargements par type. On voit tout avant, et tout peut être remis. */
export function SortCard({ canUndo, reload }: { canUndo: number; reload: () => void }) {
  const [list, setList] = useState<DownloadFamily[] | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [done, setDone] = useState('')
  const { busy, msg, run } = useAction(reload)
  const picked = list?.filter((f) => !off.has(f.name)) ?? []
  const count = picked.reduce((n, f) => n + f.count, 0)

  const look = () => { setDone(''); void run(async () => { setOff(new Set()); setList(await getLooseDownloads()) }) }
  return (
    <Card title="Ranger tes téléchargements" anchor="sort-downloads" flush>
      <div className="care-ask">
        <p>{!list ? 'Tout est en vrac ? Hune range chaque fichier dans son dossier : Images, Vidéos, Documents… Rien n’est supprimé.'
          : list.length === 0 ? 'Rien à ranger : ton dossier est propre.' : 'Décoche ce que tu veux laisser en place.'}</p>
        <button type="button" className={`button ${list ? 'button-sm' : 'button-primary'}`} disabled={busy} data-press="sort-downloads" onClick={look}>{list ? 'Regarder à nouveau' : 'Voir ce qui traîne'}</button>
      </div>
      {list && list.length > 0 && (
        <>
          <ul className="care-list sort-list">
            {list.map((f) => (
              <li key={f.name}>
                <label className="care-row">
                  <input type="checkbox" checked={!off.has(f.name)} disabled={busy}
                    onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(f.name); else n.add(f.name); return n })} />
                  <span className="care-name"><b>{f.name}</b><span className="muted small" title={f.files.join('\n')}>{files(f.count)} : {f.files.slice(0, 3).join(', ')}{f.count > 3 ? '…' : ''}</span></span>
                  <span className="small care-size">{fileSize(f.bytes)}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="care-bar">
            <button type="button" className="button button-primary" disabled={busy || count === 0}
              onClick={() => run(async () => { setDone(report(await sortDownloads(picked.map((f) => f.name)), 'rangé')); setList(null) })}>{busy ? 'Rangement…' : `Ranger ${files(count)}`}</button>
          </div>
        </>
      )}
      {(done || canUndo > 0) && (
        <div className="care-bin">
          <span role="status">{done || `Dernier rangement : ${files(canUndo)}.`}</span>
          {canUndo > 0 && <button type="button" className="button button-sm" disabled={busy} onClick={() => run(async () => { setDone(report(await undoSort(), 'remis')); setList(null) })}>Tout remettre comme avant</button>}
        </div>
      )}
      {msg && !msg.ok && <p className="small pad accent-text-warn" role="status">{msg.text}</p>}
    </Card>
  )
}
