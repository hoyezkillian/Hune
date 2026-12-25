// Publier les vidéos fabriquées : connexion des comptes YouTube et TikTok (une fois),
// puis « Publier » sur une vidéo.
import { useState } from 'react'
import { HowTo } from '../../components/Help'
import { useAction } from '../../components/useAction'
import { connectPublish, disconnectPublish, isLive, openExternal, publishVideo, savePublishApp } from '../../core/api'
import type { EditorMedia, PublishPlatform, PublishStatus } from '../../core/types'

type P = 'youtube' | 'tiktok'
const NAMES: Record<P, string> = { youtube: 'YouTube', tiktok: 'TikTok' }

/** Carte « Comptes » : état de chaque plateforme et guide pas à pas pour la brancher. */
export function PublishAccounts({ data, reload }: { data: PublishStatus | null; reload: () => void }) {
  const [open, setOpen] = useState<P | null>(null)
  const act = useAction(reload)
  if (!data) return <p className="muted small">Lecture des comptes…</p>
  return (
    <ul className="items publish-accounts">
      {(['youtube', 'tiktok'] as P[]).map((p) => {
        const s = data[p]
        return (
          <li key={p}>
            <div className="publish-row">
              <span className={`publish-logo logo-${p}`} aria-hidden>{p === 'youtube' ? '▶' : '♪'}</span>
              <span className="media-text">
                <b>{NAMES[p]}</b>
                <span className="muted small">{s.connected ? `Connecté${s.account ? ` : ${s.account}` : ''}` : s.clientId ? 'Presque prêt : connecte-toi' : 'Pas encore branché'}</span>
              </span>
              <span className="row-buttons">
                {s.connected
                  ? <button type="button" className="button button-sm" disabled={act.busy || !isLive} onClick={() => act.run(() => disconnectPublish(p))}>Déconnecter</button>
                  : s.clientId && s.hasSecret
                    ? <button type="button" className="button button-primary button-sm" disabled={act.busy || !isLive} onClick={() => act.run(async () => { const r = await connectPublish(p); await openExternal(r.url) })}>Se connecter</button>
                    : null}
                <button type="button" className="button button-sm" onClick={() => setOpen(open === p ? null : p)}>{open === p ? 'Fermer' : s.clientId || s.connected ? 'Modifier' : 'Brancher'}</button>
              </span>
            </div>
            {open === p && <Setup platform={p} s={s} onSaved={() => { setOpen(null); reload() }} />}
          </li>
        )
      })}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </ul>
  )
}

function Link({ href, children }: { href: string; children: React.ReactNode }) {
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>
}

function Setup({ platform, s, onSaved }: { platform: P; s: PublishPlatform; onSaved: () => void }) {
  const [id, setId] = useState(s.clientId)
  const [secret, setSecret] = useState('')
  const save = useAction(onSaved)
  return (
    <form className="settings publish-setup" onSubmit={(e) => { e.preventDefault(); save.run(() => savePublishApp(platform, id, secret)) }}>
      <p className="small">{NAMES[platform]} demande deux codes gratuits, à créer une seule fois. Ils restent sur ton PC.</p>
      <HowTo title="Où trouver ces deux codes ?" open={!s.clientId}>
      {platform === 'youtube' ? (
        <ol className="small publish-steps">
          <li>Sur <Link href="https://console.cloud.google.com/projectcreate">Google Cloud</Link>, crée un projet nommé <span className="mono">Hune</span>.</li>
          <li>Dans <Link href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">la bibliothèque d’API</Link>, active <b>YouTube Data API v3</b>.</li>
          <li>Dans <Link href="https://console.cloud.google.com/auth/overview">Google Auth Platform</Link>, choisis <b>Externe</b>, puis ajoute ton adresse Gmail dans <b>Audience › Utilisateurs test</b>.</li>
          <li>Dans <i>Clients</i>, crée un client <b>Application de bureau</b>, puis copie son ID et son code secret.</li>
        </ol>
      ) : (
        <ol className="small publish-steps">
          <li>Sur <Link href="https://developers.tiktok.com/apps">TikTok for Developers</Link>, crée une appli (plateforme <b>Desktop</b>).</li>
          <li>Ajoute les produits <b>Login Kit</b> et <b>Content Posting API</b>, avec les droits <span className="mono">user.info.basic</span> et <span className="mono">video.upload</span>.</li>
          <li>Dans Login Kit, colle cette adresse de redirection : <code className="mono copyable">{s.redirectUri}</code> <button type="button" className="button button-sm" onClick={() => navigator.clipboard?.writeText(s.redirectUri)}>Copier</button></li>
          <li>Onglet <b>Sandbox</b> : ajoute ton compte comme <b>Target user</b>, puis copie le <b>Client key</b> et le <b>Client secret</b>.</li>
        </ol>
      )}
      </HowTo>
      <label>{platform === 'youtube' ? 'ID client' : 'Client key'}<input className="input mono" value={id} onChange={(e) => setId(e.target.value)} autoComplete="off" /></label>
      <label>{platform === 'youtube' ? 'Code secret du client' : 'Client secret'}<input className="input mono" type="password" value={secret} placeholder={s.hasSecret ? 'déjà enregistré (laisse vide pour le garder)' : ''} onChange={(e) => setSecret(e.target.value)} autoComplete="off" /></label>
      <button type="submit" className="button button-primary button-sm" disabled={save.busy || !isLive || !id.trim() || (!secret.trim() && !s.hasSecret)}>Enregistrer</button>
      {save.msg && !save.msg.ok && <p className="accent-text-warn small">{save.msg.text}</p>}
    </form>
  )
}

/** Sous une vidéo fabriquée : choisir la plateforme, le titre, la visibilité, et envoyer. */
export function PublishForm({ media, status, onSent, onClose }: { media: EditorMedia; status: PublishStatus | null; onSent: () => void; onClose: () => void }) {
  const [p, setP] = useState<P>('youtube')
  const [title, setTitle] = useState(media.name.replace(/\.mp4$/i, '').replace(/ \(montage\)$/, ''))
  const [description, setDescription] = useState('')
  const [tags, setTags] = useState('')
  const [privacy, setPrivacy] = useState<'private' | 'unlisted' | 'public'>('private')
  const send = useAction(onSent)
  const s = status?.[p]
  return (
    <form className="settings publish-form" onSubmit={(e) => {
      e.preventDefault()
      send.run(() => publishVideo(p, { id: media.id, title, description, privacy, tags: tags.split(',').map((t) => t.trim()).filter(Boolean) }))
    }}>
      <div className="seg" role="group" aria-label="Plateforme">
        {(['youtube', 'tiktok'] as P[]).map((x) => <button key={x} type="button" className={p === x ? 'is-on' : ''} aria-pressed={p === x} onClick={() => setP(x)}>{NAMES[x]}</button>)}
      </div>
      {!s?.connected ? (
        <p className="muted small">Branche d’abord {NAMES[p]} dans la carte juste en dessous.</p>
      ) : p === 'youtube' ? (
        <>
          <label>Titre<input className="input" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} /></label>
          <label>Description<textarea className="input" rows={3} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <label>Tags (séparés par des virgules)<input className="input" value={tags} placeholder="elden ring, malenia, twitch" onChange={(e) => setTags(e.target.value)} /></label>
          <div className="seg" role="group" aria-label="Visibilité">
            {([['private', 'Privée'], ['unlisted', 'Non répertoriée'], ['public', 'Publique']] as const).map(([v, l]) => <button key={v} type="button" className={privacy === v ? 'is-on' : ''} aria-pressed={privacy === v} onClick={() => setPrivacy(v)}>{l}</button>)}
          </div>
          <p className="muted small">La vidéo arrive en privé : rends-la publique dans YouTube Studio.</p>
        </>
      ) : (
        <p className="muted small">La vidéo arrive dans tes brouillons TikTok. Tu la termines dans l’appli.</p>
      )}
      <span className="row-buttons">
        <button type="submit" className="button button-primary button-sm" disabled={send.busy || !isLive || !s?.connected || (p === 'youtube' && !title.trim())}>
          {p === 'youtube' ? 'Envoyer sur YouTube' : 'Envoyer dans mes brouillons TikTok'}
        </button>
        <button type="button" className="button button-sm" onClick={onClose}>Fermer</button>
      </span>
      {send.msg && !send.msg.ok && <p className="accent-text-warn small">{send.msg.text}</p>}
    </form>
  )
}
