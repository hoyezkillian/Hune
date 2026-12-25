import { useState } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { fetchVideoLink } from '../../core/api'
import { setVideoLink, useVideoLink } from './link'

/** Une vidéo YouTube ou TikTok en .mp4, seulement si on a le droit de la récupérer. */
export function LinkCard({ onStarted }: { onStarted: () => void }) {
  const url = useVideoLink()
  // L'accord vaut pour un seul lien : un autre lien le redemande.
  const [allowedFor, setAllowedFor] = useState('')
  const allowed = url !== '' && allowedFor === url
  const { busy, msg, run } = useAction(onStarted)
  const submit = async () => {
    if (await run(() => fetchVideoLink(url, allowed), 'C’est parti : elle arrive dans tes fichiers prêts.')) setVideoLink('')
  }
  return (
    <Card title="Récupérer ta vidéo avec son lien" anchor="video-link">
      <form className="link-form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <p className="muted">Tu n’as plus l’original ? Colle le lien de ta vidéo YouTube ou TikTok, Hune la remet sur ton PC en MP4.</p>
        <input className="input" type="url" required value={url} placeholder="https://…" aria-label="Lien de la vidéo" onChange={(e) => setVideoLink(e.target.value)} />
        <label className="check"><input type="checkbox" checked={allowed} onChange={(e) => setAllowedFor(e.target.checked ? url : '')} /> <span>C’est ma vidéo, ou j’ai le droit de la récupérer.</span></label>
        <button type="submit" className="button button-primary" disabled={busy || !url.trim() || !allowed}>Récupérer en MP4</button>
        {msg && <p className={`small${msg.ok ? '' : ' accent-text-warn'}`} role="status">{msg.text}</p>}
        <p className="muted small">YouTube interdit dans ses règles de télécharger sans son accord. Pour tes vidéos, YouTube Studio a son propre bouton « Télécharger ». Les vidéos privées ou protégées ne passent pas.</p>
      </form>
    </Card>
  )
}
