import { useEffect, useState } from 'react'
import { DismissButton } from '../../components/DismissButton'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { useDismiss } from '../../components/useDismiss'
import { dismissToolJob, isLive, toolFileBlob, toolFileUrl, toolJobAction } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { ToolboxOverview, ToolJob } from '../../core/types'
import { fileSize } from './files'

/** La capture en petit, lue avec le jeton : une balise <img> ne sait pas l'envoyer. */
function Preview({ id }: { id: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let url = ''
    let left = false
    toolFileBlob(id).then((b) => {
      if (left) return
      url = URL.createObjectURL(b)
      setSrc(url)
    }).catch(() => { /* fichier déjà déplacé : pas d'aperçu */ })
    return () => { left = true; URL.revokeObjectURL(url) }
  }, [id])
  return src ? <img className="job-preview" src={src} alt="Aperçu de la capture" /> : null
}

function Row({ job: j, data, reload, onDismiss }: { job: ToolJob; data: ToolboxOverview; reload: () => void; onDismiss: () => void }) {
  const { busy, msg, run } = useAction(reload)
  return (
    <li className={j.state === 'error' ? 'accent-warning' : ''}>
      <div className="job-line">
        <span className="job-name"><b title={j.file || j.title}>{j.state === 'done' ? j.file : j.title}</b>
          <span className="muted small">
            {j.state === 'running' ? `${j.step}${j.progress > 0 ? ` ${Math.round(j.progress * 100)} %` : ''}`
              : j.state === 'error' ? (j.error === 'annulé' ? 'Annulé.' : `Raté : ${j.error}.`)
                : `${fileSize(j.bytes)} · ${timeAgo(j.started)}`}
          </span>
        </span>
        <span className="row-buttons">
          {j.state === 'running' && <button type="button" className="button button-sm" disabled={busy || !isLive} onClick={() => run(() => toolJobAction(j.id, 'cancel'))}>Annuler</button>}
          {j.state === 'done' && data.windows && <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => toolJobAction(j.id, 'copy'), 'Copié. Dans Discord ou un mail, fais Ctrl+V.')}>Copier</button>}
          {j.state === 'done' && data.local && <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => toolJobAction(j.id, 'open'))}>Ouvrir le dossier</button>}
          {j.state === 'done' && !data.local && <a className="button button-sm" href={toolFileUrl(j.id)}>Télécharger</a>}
          {j.state !== 'running' && <DismissButton name={j.file || j.title} onClick={onDismiss} />}
        </span>
      </div>
      {j.state === 'running' && <progress className="editor-progress" value={j.progress} max={1} aria-label="Avancement" />}
      {j.state === 'done' && j.note && <span className="muted small">{j.note}</span>}
      {j.state === 'done' && j.kind === 'capture' && isLive && <Preview id={j.id} />}
      {msg && msg.text && <span className={`small${msg.ok ? '' : ' accent-text-warn'}`} role="status">{msg.text}</span>}
    </li>
  )
}

export function ResultsCard({ data, reload }: { data: ToolboxOverview; reload: () => void }) {
  const [all, setAll] = useState(false)
  const { shown, finished, error, dismiss } = useDismiss(data.jobs, dismissToolJob)
  if (shown.length === 0) return null
  const jobs = all ? shown : shown.slice(0, 5)
  return (
    <Card title="Tes fichiers prêts" action={finished.length > 1 && <button type="button" className="button button-sm" title="Vider la liste. Rien n’est supprimé de ton PC." onClick={() => dismiss(finished)}>Tout retirer</button>}>
      <ul className="items job-list">{jobs.map((j) => <Row key={j.id} job={j} data={data} reload={reload} onDismiss={() => dismiss([j.id])} />)}</ul>
      {error && <p className="small accent-text-warn" role="status">{error}</p>}
      {shown.length > jobs.length && <button type="button" className="button button-sm" onClick={() => setAll(true)}>Voir les {shown.length}</button>}
      <p className="muted small job-dir">Ils sont rangés dans <code className="mono">{data.outputDir}</code>. Tes originaux ne bougent pas.{finished.length > 0 && ' La croix retire la ligne d’ici, le fichier reste dans le dossier.'}</p>
    </Card>
  )
}
