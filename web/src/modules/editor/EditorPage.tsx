import { useState } from 'react'
import { AgentError, DemoBadge } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { DismissButton } from '../../components/DismissButton'
import { Help } from '../../components/Help'
import { Card, PageHero } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { useDismiss } from '../../components/useDismiss'
import { cancelEditorJob, deleteEditorMedia, dismissEditorJob, downloadVod, isLive, saveEditorSettings, useEditor, usePublish } from '../../core/api'
import { PublishAccounts, PublishForm } from './Publish'
import type { EditorJob, EditorMedia, EditorOverview, EditorVod, PublishStatus } from '../../core/types'
import { EmptyArt } from '../overview/Widgets'
import { editorArt } from './art'
import { ClipsCard } from './ClipsCard'
import { Editor, type Opened } from './Editor'
import { estimateSize, fmtTime, openedKey, QUALITIES, type Quality } from './segments'

const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const size = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} Go` : `${Math.round(mb)} Mo`)

/** HUNE Editor : choisir une vidéo, puis l'ouvrir dans l'éditeur. */
export function EditorPage() {
  const { data, error, reload } = useEditor()
  const [opened, setOpened] = useState<Opened | null>(null)
  const [settings, setSettings] = useState(false)
  const publish = usePublish()

  const head = (
    <PageHero path="editor" title="HUNE Editor" lede="découpe et montage"
      intro="Choisis tes meilleurs moments, Hune en fait une vidéo."
      aside={!isLive && <DemoBadge />} />
  )
  if (!data) {
    return (
      <>
        <AsciiBackdrop art={editorArt} />
        {head}
        <AgentError error={error} />
        {!error && <p className="empty">Chargement…</p>}
      </>
    )
  }
  const running = data.jobs.filter((j) => j.state === 'running')

  if (opened) {
    return (
      <>
        <AsciiBackdrop art={editorArt} speed={running.length ? 1.6 : 1} />
        {head}
        <Editor key={openedKey(opened)} media={opened} data={data} onClose={() => setOpened(null)} onExported={reload} />
      </>
    )
  }

  return (
    <>
      <AsciiBackdrop art={editorArt} speed={running.length ? 1.6 : 1} />
      {head}
      <AgentError error={error} />
      <Jobs jobs={data.jobs} onChange={reload} />
      <ClipsCard onOpen={setOpened} />
      <div className="grid-main mt">
        <Card anchor="editor-vods" title="Tes rediffusions Twitch" help="vod" className="editor-vods">
          <Vods data={data} onOpen={setOpened} onChange={reload} />
        </Card>
        <div className="stack">
          <Card anchor="recordings" title="Enregistrements OBS" help="obs" action={<button type="button" className="button button-sm" onClick={() => setSettings((s) => !s)}>{settings ? 'Fermer' : 'Dossiers'}</button>}>
            {settings && <Folders data={data} onSaved={() => { setSettings(false); reload() }} />}
            <Files items={data.recordings} empty={`Aucune vidéo trouvée. Choisis où chercher avec « Dossiers ».`}
              onOpen={(m) => setOpened({ id: m.id, title: m.name.replace(/\.[^.]+$/, '') })} />
          </Card>
          <Card anchor="exports" title="Vidéos fabriquées">
            <Files items={data.exports} empty="Tes montages arriveront ici." onOpen={(m) => setOpened({ id: m.id, title: m.name.replace(/\.mp4$/i, '') })} canDelete onChange={reload} publish={publish.data} />
            <p className="muted small editor-dir">Dossier : <code className="mono">{data.dirs.outputDir}</code></p>
          </Card>
          <Card anchor="publish" title="Publier sur YouTube et TikTok">
            <PublishAccounts data={publish.data} reload={publish.reload} />
          </Card>
        </div>
      </div>
    </>
  )
}

function Jobs({ jobs, onChange }: { jobs: EditorJob[]; onChange: () => void }) {
  const cancel = useAction(onChange)
  const { shown, finished, error, dismiss } = useDismiss(jobs, dismissEditorJob)
  if (shown.length === 0) return null
  return (
    <Card title={finished.length < shown.length ? 'En cours' : 'Terminé'} className="mt"
      action={finished.length > 1 && <button type="button" className="button button-sm" title="Vider la liste. Rien n’est supprimé de ton PC." onClick={() => dismiss(finished)}>Tout retirer</button>}>
      <ul className="items editor-jobs">
        {shown.slice(0, 5).map((j) => (
          <li key={j.id} className={j.state === 'error' ? 'accent-warning' : j.state === 'done' ? 'accent-ok' : ''}>
            <div className="editor-job-line">
              <b>{({ download: 'Téléchargement', captions: 'Sous-titres', upload: 'Envoi', export: 'Export' } as const)[j.kind]} · {j.title}</b>
              {j.state === 'running' && <button type="button" className="button button-sm" disabled={cancel.busy || !isLive} onClick={() => cancel.run(() => cancelEditorJob(j.id))}>Annuler</button>}
              {j.state !== 'running' && <DismissButton name={j.title} onClick={() => dismiss([j.id])} />}
            </div>
            {j.state === 'running' && <progress className="editor-progress" value={j.progress} max={1} aria-label="Avancement" />}
            <span className="muted small">
              {j.state === 'running' ? `${j.step} ${Math.round(j.progress * 100)} %` : j.state === 'done' ? (j.kind === 'upload' && !j.link ? 'Envoyé : termine dans l’appli TikTok.' : 'Terminé.') : `Échec : ${j.error}`}
              {j.link && <> <a href={j.link} target="_blank" rel="noreferrer">Voir la vidéo</a></>}
            </span>
          </li>
        ))}
      </ul>
      {error && <p className="small accent-text-warn editor-dir" role="status">{error}</p>}
      {finished.length > 0 && <p className="muted small editor-dir">La croix retire la ligne d’ici, tes vidéos restent sur ton PC.</p>}
    </Card>
  )
}

function Vods({ data, onOpen, onChange }: { data: EditorOverview; onOpen: (o: Opened) => void; onChange: () => void }) {
  const dl = useAction(onChange)
  const del = useAction(onChange)
  const [picking, setPicking] = useState<string | null>(null) // VOD dont on choisit la qualité
  if (data.vods.length === 0) {
    return <EmptyArt art={String.raw` [ ▶ ]  ...`} text="Aucune rediffusion. Relie ta chaîne, et active « Enregistrer les anciennes diffusions » sur Twitch." action={<a className="button button-sm" href="#/stream">Ouvrir HUNE Studio</a>} />
  }
  const job = (id: string) => data.jobs.find((j) => j.kind === 'download' && j.target === id && j.state === 'running')
  return (
    <>
      <ul className="media editor-media">
        {data.vods.map((v: EditorVod) => {
          const j = job(v.id)
          return (
            <li key={v.id}>
              {v.thumbnailUrl ? <img className="thumb" src={v.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="thumb thumb-empty" aria-hidden>▶ VOD</span>}
              <span className="media-text">
                <b>{v.title}</b>
                <span className="muted small">{date(v.createdAt)} · {fmtTime(v.durationSeconds)}{v.media ? ` · sur le PC (${size(v.media.sizeMb)})` : ''}</span>
                {j && <progress className="editor-progress" value={j.progress} max={1} aria-label="Téléchargement" />}
              </span>
              <span className="row-buttons">
                {j ? (
                  <>
                    <button type="button" className="button button-primary button-sm" title="Éditer pendant le téléchargement : la vidéo se lit depuis Twitch"
                      onClick={() => onOpen({ id: `twitch/${v.id}`, title: v.title, duration: v.durationSeconds })}>Éditer</button>
                    <span className="muted small mono">{Math.round(j.progress * 100)} %</span>
                  </>
                )
                  : v.media ? (
                    <>
                      <button type="button" className="button button-primary button-sm" onClick={() => onOpen({ id: v.media!.id, title: v.title, duration: v.durationSeconds })}>Éditer</button>
                      <ConfirmButton label="Retirer" confirm="Retirer du PC ?" title="Supprimer la copie sur le PC (la VOD reste sur Twitch)" disabled={del.busy || !isLive}
                        onConfirm={() => del.run(() => deleteEditorMedia(v.media!.id))} />
                    </>
                  ) : (
                    <>
                      <button type="button" className="button button-primary button-sm" title="Lire la VOD depuis Twitch et poser tes morceaux tout de suite, sans la télécharger"
                        onClick={() => onOpen({ id: `twitch/${v.id}`, title: v.title, duration: v.durationSeconds })}>Éditer</button>
                      <button type="button" className={`button button-sm${picking === v.id ? ' is-armed' : ''}`} title="Garder une copie complète sur le PC" aria-expanded={picking === v.id}
                        onClick={() => setPicking((p) => (p === v.id ? null : v.id))}>Télécharger</button>
                    </>
                  )}
              </span>
              {picking === v.id && !j && !v.media && (
                <QualityPicker seconds={v.durationSeconds} disabled={dl.busy || !isLive} onCancel={() => setPicking(null)}
                  onPick={(q) => { setPicking(null); dl.run(() => downloadVod(v.id, v.title, q)) }} />
              )}
            </li>
          )
        })}
      </ul>
      {dl.msg && !dl.msg.ok && <p className="accent-text-warn small editor-dir">{dl.msg.text}</p>}
      <p className="muted small editor-dir">« Éditer » suffit, pas besoin de télécharger. <Help term="editVsDownload" /></p>
    </>
  )
}

const qualityKey = 'hune-editor-quality'

/** Choix de la qualité avant de télécharger : un clic sur une carte lance le téléchargement. */
function QualityPicker({ seconds, disabled, onPick, onCancel }: { seconds: number; disabled: boolean; onPick: (q: Quality) => void; onCancel: () => void }) {
  const last = (localStorage.getItem(qualityKey) ?? 'source') as Quality
  return (
    <div className="editor-quality" role="group" aria-label="Qualité du téléchargement">
      <span className="small"><b>Quelle qualité ?</b> <span className="muted">Un clic lance le téléchargement.</span></span>
      <button type="button" className="button button-sm" onClick={onCancel}>Annuler</button>
      <span className="editor-quality-list">
        {QUALITIES.map((q) => (
          <button key={q.id} type="button" className={`editor-quality-opt${q.id === last ? ' is-last' : ''}`} disabled={disabled}
            onClick={() => { try { localStorage.setItem(qualityKey, q.id) } catch { /* rien */ } onPick(q.id) }}>
            <b>{q.label}</b>
            <span className="muted small">{q.hint}</span>
            <span className="mono small">{seconds ? estimateSize(seconds, q.mbps) : ''}</span>
          </button>
        ))}
      </span>
    </div>
  )
}

function Files({ items, empty, onOpen, canDelete, onChange, publish }: { items: EditorMedia[]; empty: string; onOpen: (m: EditorMedia) => void; canDelete?: boolean; onChange?: () => void; publish?: PublishStatus | null }) {
  const del = useAction(onChange)
  const [sharing, setSharing] = useState<string | null>(null)
  if (items.length === 0) return <p className="empty muted">{empty}</p>
  return (
    <ul className="items">
      {items.slice(0, 12).map((m) => (
        <li key={m.id} className="editor-file">
          <span className="media-text"><b>{m.name}</b><span className="muted small">{date(m.modTime)} · {size(m.sizeMb)}</span></span>
          <span className="row-buttons">
            {publish !== undefined && <button type="button" className={`button button-sm${sharing === m.id ? ' is-armed' : ''}`} onClick={() => setSharing(sharing === m.id ? null : m.id)}>Publier</button>}
            <button type="button" className="button button-sm" onClick={() => onOpen(m)}>Éditer</button>
            {canDelete && <ConfirmButton label="Supprimer" confirm="Sûr ?" disabled={del.busy || !isLive} onConfirm={() => del.run(() => deleteEditorMedia(m.id))} />}
          </span>
          {sharing === m.id && <PublishForm media={m} status={publish ?? null} onClose={() => setSharing(null)} onSent={() => { setSharing(null); onChange?.() }} />}
        </li>
      ))}
    </ul>
  )
}

function Folders({ data, onSaved }: { data: EditorOverview; onSaved: () => void }) {
  const [s, setS] = useState(data.settings)
  const save = useAction(onSaved)
  const field = (key: keyof typeof s, label: string) => (
    <label>{label}<input className="input" value={s[key]} placeholder={data.dirs[key]} onChange={(e) => setS({ ...s, [key]: e.target.value })} /></label>
  )
  return (
    <form className="settings editor-folders" onSubmit={(e) => { e.preventDefault(); save.run(() => saveEditorSettings(s)) }}>
      <p className="muted small">Laisse vide pour garder le dossier proposé.</p>
      {field('recordingsDir', 'Enregistrements d’OBS')}
      {field('musicDir', 'Musiques')}
      {field('outputDir', 'Vidéos fabriquées')}
      <button type="submit" className="button button-primary button-sm" disabled={save.busy || !isLive}>Enregistrer</button>
      {save.msg && !save.msg.ok && <p className="accent-text-warn small">{save.msg.text}</p>}
    </form>
  )
}

/** Bouton en deux clics : le premier demande confirmation, le second agit (3 s pour confirmer). */
function ConfirmButton({ label, confirm, title, disabled, onConfirm }: { label: string; confirm: string; title?: string; disabled?: boolean; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  return (
    <button type="button" className={`button button-sm${armed ? ' is-armed' : ''}`} title={title} disabled={disabled}
      onClick={() => {
        if (armed) { setArmed(false); onConfirm(); return }
        setArmed(true)
        setTimeout(() => setArmed(false), 3000)
      }}>
      {armed ? confirm : label}
    </button>
  )
}
