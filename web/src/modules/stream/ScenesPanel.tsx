// Les scènes d'OBS sans ouvrir OBS : un clic pour changer ce que voient les spectateurs,
// l'image de la scène à arranger à la souris, l'écran à montrer et le son.
import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, send, sendObs, useObs } from '../../core/api'
import type { ObsScene, ObsSound, ObsState } from '../../core/types'
import { AddItem, SceneItems } from './SceneItems'
import { IconMic, IconSpeaker } from './sceneIcons'
import { templates } from './scenes'
import { SceneStage } from './SceneStage'
import { useShot } from './useShots'

export function ScenesPanel() {
  const { data, reload } = useObs()
  if (!data) return null
  return (
    <Card anchor="obs-scenes" title="Scènes OBS" className="mt scenes-panel" action={data.connected && <span className="muted">{data.streaming ? 'en direct' : 'OBS branché'}</span>}>
      {data.connected ? <Scenes obs={data} reload={reload} /> : <ConnectObs error={data.error} onDone={reload} />}
    </Card>
  )
}

function Scenes({ obs, reload }: { obs: ObsState; reload: () => void }) {
  const [editing, setEditing] = useState('')
  const [item, setItem] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [missing, setMissing] = useState<string[]>([])
  const show = useAction(reload)
  const place = useAction(reload)
  // Sans choix, on travaille sur la scène affichée.
  const scene = obs.scenes.find((s) => s.name === editing) ?? obs.scenes.find((s) => s.name === obs.current) ?? obs.scenes[0]
  const edit = (name: string) => { setEditing(name); setItem(null) }
  const fresh = obs.scenes.every((s) => s.items.length === 0) // OBS tout neuf

  return (
    <>
      <p className="scenes-help">Clique sur une scène pour la montrer à tes spectateurs. « Modifier » la prépare sans l’afficher.</p>
      {fresh && <StarterPack onDone={(missing) => { setMissing(missing); reload() }} />}
      {missing.length > 0 && <p className="notice small">Tes scènes sont prêtes, mais il manque quelque chose. {missing.join(' · ')} <button type="button" className="linkbtn" onClick={() => setMissing([])}>OK</button></p>}
      <ul className="scene-strip">
        {obs.scenes.map((s) => (
          <SceneTile key={s.name} scene={s} current={s.name === obs.current} streaming={obs.streaming} editing={s.name === scene?.name} ratio={obs.width / obs.height || 16 / 9} busy={show.busy}
            onShow={() => { edit(s.name); if (s.name !== obs.current) show.run(() => sendObs('POST', '/switch', { scene: s.name })) }} onEdit={() => edit(s.name)} />
        ))}
        <li><button type="button" className="scene-new" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>{adding ? 'Annuler' : '+ Nouvelle scène'}</button></li>
      </ul>
      {show.msg && !show.msg.ok && <p className="accent-text-warn small">{show.msg.text}</p>}
      {adding && <NewScene onDone={(name) => { setAdding(false); edit(name); reload() }} />}

      {scene && (
        <section className="scene-work">
          <SceneHead key={scene.name} scene={scene} obs={obs} onRenamed={(n) => { edit(n); reload() }} onRemoved={() => { edit(''); reload() }} />
          <div className="scene-grid">
            <div>
              <SceneStage scene={scene} ratio={obs.width / obs.height || 16 / 9} selected={item} onSelect={setItem}
                onPlace={(id, rect) => place.run(() => sendObs('PUT', '/items', { scene: scene.name, id, rect })).then(() => new Promise((r) => setTimeout(r, 250)))} />
              {place.msg && !place.msg.ok
                ? <p className="accent-text-warn small">{place.msg.text}</p>
                : <p className="muted small stage-tip">Glisse un élément pour le déplacer, tire un coin pour l’agrandir.</p>}
              <AddItem scene={scene.name} kinds={obs.kinds} onAdded={(id) => { setItem(id); reload() }} />
            </div>
            <SceneItems scene={scene} selected={item} onSelect={setItem} onChange={reload} />
          </div>
        </section>
      )}
      <Sounds obs={obs} onChange={reload} />
    </>
  )
}

function SceneTile({ scene, current, streaming, editing, ratio, busy, onShow, onEdit }: {
  scene: ObsScene; current: boolean; streaming: boolean; editing: boolean; ratio: number; busy: boolean; onShow: () => void; onEdit: () => void
}) {
  const image = useShot(scene.name, 320, current ? 3_000 : 15_000, scene)
  return (
    <li className={`scene-tile${current ? ' is-current' : ''}${editing ? ' is-editing' : ''}`}>
      <button type="button" className="scene-shot" style={{ aspectRatio: ratio }} aria-pressed={current} aria-label={`Montrer ${scene.name}`} disabled={busy} onClick={onShow}>
        {image && <img src={image} alt="" draggable={false} />}
        {current && <span className="scene-badge">{streaming && <span className="status-dot" aria-hidden />}{streaming ? 'en direct' : 'affichée'}</span>}
      </button>
      <div className="scene-tile-foot"><b title={scene.name}>{scene.name}</b><button type="button" className="linkbtn small muted" onClick={onEdit}>Modifier</button></div>
    </li>
  )
}

function SceneHead({ scene, obs, onRenamed, onRemoved }: { scene: ObsScene; obs: ObsState; onRenamed: (name: string) => void; onRemoved: () => void }) {
  const [name, setName] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const act = useAction()
  const current = scene.name === obs.current

  function rename(e: FormEvent) {
    e.preventDefault()
    const next = (name ?? '').trim()
    if (!next || next === scene.name) return setName(null)
    act.run(async () => { await sendObs('PUT', '/scenes', { scene: scene.name, name: next }); onRenamed(next) })
  }
  return (
    <header className="scene-head">
      {name === null ? (
        <>
          <h3>{scene.name}</h3>
          <span className="muted small">{current ? (obs.streaming ? 'tes spectateurs la voient en ce moment' : 'affichée dans OBS') : 'pas affichée : tu peux la préparer tranquillement'}</span>
          <div className="row-buttons">
            <button type="button" className="button button-sm" onClick={() => setName(scene.name)}>Renommer</button>
            {!current && obs.scenes.length > 1 && (
              <button type="button" className={`button button-sm${armed ? ' is-armed' : ''}`} disabled={act.busy} onBlur={() => setArmed(false)}
                onClick={() => (armed ? act.run(async () => { await sendObs('DELETE', `/scenes?scene=${encodeURIComponent(scene.name)}`); onRemoved() }) : setArmed(true))}>{armed ? 'Oui, supprimer' : 'Supprimer'}</button>
            )}
          </div>
        </>
      ) : (
        <form className="scene-rename" onSubmit={rename}>
          <input className="input" autoFocus aria-label="Nom de la scène" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="button button-primary button-sm" disabled={act.busy}>Enregistrer</button>
          <button type="button" className="button button-sm" onClick={() => setName(null)}>Annuler</button>
        </form>
      )}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </header>
  )
}

interface Created { scenes: string[]; warnings: string[] }

function NewScene({ onDone }: { onDone: (name: string) => void }) {
  const [warning, setWarning] = useState<{ text: string; scene: string } | null>(null)
  const act = useAction()
  const create = (template: string) => act.run(async () => {
    const r = await sendObs<Created>('POST', '/scenes', { template })
    if (r.warnings.length) setWarning({ text: r.warnings.join(' · '), scene: r.scenes[0] })
    else onDone(r.scenes[0])
  })
  if (warning) return <p className="notice small">Scène créée, mais il manque quelque chose. {warning.text} <button type="button" className="linkbtn" onClick={() => onDone(warning.scene)}>Voir la scène</button></p>
  return (
    <div className="scene-templates">
      {templates.map((t) => <button key={t.id} type="button" disabled={act.busy} onClick={() => create(t.id)}><b>{t.label}</b><span className="muted small">{t.help}</span></button>)}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </div>
  )
}

function StarterPack({ onDone }: { onDone: (missing: string[]) => void }) {
  const act = useAction()
  return (
    <div className="scene-starter">
      <div><b>Tes scènes sont vides</b><p className="muted small">Hune peut en préparer cinq : Ça commence, En jeu, Discussion, Pause et Fin. Tu changes ensuite ce que tu veux.</p></div>
      <button type="button" className="button button-primary button-sm" disabled={act.busy || !isLive} onClick={() => act.run(async () => { onDone((await sendObs<Created>('POST', '/scenes', { template: 'pack' })).warnings) })}>{act.busy ? 'Création…' : 'Créer mes scènes'}</button>
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </div>
  )
}

function Sounds({ obs, onChange }: { obs: ObsState; onChange: () => void }) {
  const act = useAction(onChange)
  return (
    <section className="scene-sounds" data-anchor="obs-sound">
      {obs.sounds.length > 0 && <h3>Son</h3>}
      <ul>{obs.sounds.map((s) => <SoundRow key={s.name} sound={s} run={(c) => act.run(() => sendObs('PUT', '/sound', { name: s.name, ...c }))} />)}</ul>
      {obs.transitions.length > 1 && (
        <label className="scene-transition"><span>Passage d’une scène à l’autre</span>
          <select className="input" value={obs.transition} onChange={(e) => { const name = e.target.value; act.run(() => sendObs('PUT', '/transition', { name })) }}>
            {obs.transitions.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
      )}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </section>
  )
}

function SoundRow({ sound, run }: { sound: ObsSound; run: (c: { muted?: boolean; volume?: number }) => Promise<unknown> }) {
  const [draft, setDraft] = useState<number | null>(null) // pendant qu'on tire le curseur
  const commit = () => { if (draft !== null) run({ volume: draft }).finally(() => setDraft(null)) }
  const Icon = sound.kind === 'mic' ? IconMic : IconSpeaker
  const volume = draft ?? sound.volume
  return (
    <li className={sound.muted ? 'is-muted' : ''}>
      <button type="button" className="icon-button" aria-pressed={sound.muted} title={sound.muted ? 'Remettre le son' : 'Couper le son'} aria-label={`${sound.muted ? 'Remettre' : 'Couper'} ${sound.name}`} onClick={() => run({ muted: !sound.muted })}><Icon off={sound.muted} /></button>
      <span className="sound-name">{sound.name}</span>
      <input type="range" min={0} max={100} value={volume} aria-label={`Volume ${sound.name}`} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <span className="mono small muted">{sound.muted ? 'coupé' : `${volume} %`}</span>
    </li>
  )
}

function ConnectObs({ error, onDone }: { error: string; onDone: () => void }) {
  const [addr, setAddr] = useState('localhost:4455')
  const [password, setPassword] = useState('')
  const auto = useAction(onDone)
  const manual = useAction(onDone)
  const [message, setMessage] = useState('')
  const connect = () => { setMessage(''); auto.run(async () => { setMessage((await sendObs<{ message: string }>('POST', '/connect')).message) }) }
  return (
    <div className="scene-connect">
      <p>Change de scène, choisis l’écran à montrer et place ta webcam d’ici, sans ouvrir OBS.</p>
      <div className="row-buttons"><button type="button" className="button button-primary" disabled={auto.busy} onClick={connect}>{auto.busy ? 'Branchement…' : 'Brancher OBS'}</button></div>
      <p className="muted small">Hune lit le mot de passe d’OBS sur ce PC et active la liaison s’il le faut.</p>
      {message ? <p className="small">{message}</p> : auto.msg && !auto.msg.ok ? <p className="accent-text-warn small">{auto.msg.text}</p> : error && <p className="muted small">État : {error}</p>}
      <details>
        <summary className="muted small">Brancher à la main (OBS sur un autre PC)</summary>
        <form className="scene-manual" onSubmit={(e) => { e.preventDefault(); manual.run(() => send('PUT', '/api/live/settings', { obsAddr: addr, ...(password ? { obsPassword: password } : {}) }), 'Enregistré : la liaison se fait dans quelques secondes.') }}>
          <p className="muted small">Dans OBS : Outils › Paramètres du serveur WebSocket › Activer, puis « Afficher les informations de connexion ».</p>
          <label className="stat-label">Adresse<input className="input" value={addr} onChange={(e) => setAddr(e.target.value)} /></label>
          <label className="stat-label">Mot de passe<input className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button type="submit" className="button button-sm" disabled={manual.busy}>Enregistrer</button>
          {manual.msg && <p className={`small ${manual.msg.ok ? 'muted' : 'accent-text-warn'}`}>{manual.msg.text}</p>}
        </form>
      </details>
    </div>
  )
}
