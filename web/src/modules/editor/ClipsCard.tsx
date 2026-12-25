import { mark } from '../../core/format'
import { useEffect, useRef, useState } from 'react'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { dismissClip, useClips } from '../../core/api'
import type { ClipIdea, ClipLive } from '../../core/types'
import type { Opened } from './Editor'
import { clipTitle, clipWhy, fmtTime } from './segments'

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

/** Clips proposés après un live : les moments où le chat s'est emballé, prêts à découper en vertical. */
export function ClipsCard({ onOpen }: { onOpen: (o: Opened) => void }) {
  const { data, error, reload } = useClips()
  const action = useAction(reload)
  const [gone, setGone] = useState<string[]>([]) // écartés à l'instant, avant la prochaine lecture
  const [undo, setUndo] = useState<ClipIdea | null>(null)
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  function drop(c: ClipIdea) {
    action.run(async () => {
      await dismissClip(c.id, true)
      setGone((l) => [...l, c.id])
      setUndo(c)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setUndo(null), 8000)
    })
  }
  function restore(c: ClipIdea) {
    action.run(async () => {
      await dismissClip(c.id, false)
      setGone((l) => l.filter((id) => id !== c.id))
      setUndo(null)
    })
  }

  if (!data) return error ? <Card anchor="clips" title="Clips proposés" className="mt"><p className="accent-text-warn small">{error}</p></Card> : null
  const lives = data.lives.map((l) => ({ ...l, clips: l.clips.filter((c) => !gone.includes(c.id)) })).filter((l) => l.clips.length > 0)
  const [latest, ...older] = lives
  const olderCount = older.reduce((n, l) => n + l.clips.length, 0)

  const list = (l: ClipLive) => (
    <div key={l.source} className="clip-live">
      <p className="clip-live-title"><b>{l.title}</b> <span className="muted small">{day(l.startedAt)}</span></p>
      <ul className="clip-list">
        {l.clips.map((c) => (
          <li key={c.id}>
            <span className="small muted">à {fmtTime(c.start)} · {Math.round(c.end - c.start)} s</span>
            <b>{clipTitle(c)}</b>
            <span className="muted small">{clipWhy(c)}</span>
            <span className="row-buttons">
              <button type="button" className="button button-primary button-sm" onClick={() => onOpen({ id: l.source, title: l.title, duration: l.durationSeconds, clip: c })}>Voir le clip</button>
              <button type="button" className="button button-sm" disabled={action.busy} onClick={() => drop(c)}>Écarter</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )

  return (
    <Card anchor="clips" title="Clips proposés" className="mt">
      {latest ? list(latest) : (
        <p className="empty muted">
          {data.onAir ? 'Tu es en live. Les clips proposés arriveront ici quand tu auras fini.'
            : data.checked > 0 ? 'Rien à proposer pour l’instant : le chat est resté calme, ou tu as tout trié.'
              : 'Tes meilleurs moments, repérés pour toi : après ton prochain live, ceux où ton chat s’emballe arriveront ici.'}
        </p>
      )}
      {older.length > 0 && (
        <details className="clip-older">
          <summary className="small">Lives précédents ({olderCount} clip{mark(olderCount)})</summary>
          {older.map(list)}
        </details>
      )}
      <div className="clip-foot">
        {undo && <p className="small" role="status">Clip écarté. <button type="button" className="linkbtn" onClick={() => restore(undo)}>Annuler</button></p>}
        {action.msg && !action.msg.ok && <p className="accent-text-warn small">{action.msg.text}</p>}
        <HowTo title="Comment Hune choisit">
          <p>Pendant ton live, Hune compte les messages du chat. Quand plusieurs personnes réagissent d’un coup, il garde le moment juste avant.</p>
          <p>Hune doit être ouvert pendant le live, et ta rediffusion disponible sur Twitch (ou un enregistrement OBS sur ce PC). Les messages et les pseudos ne sont pas gardés.</p>
        </HowTo>
      </div>
    </Card>
  )
}
