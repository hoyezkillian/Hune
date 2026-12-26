// Les scènes d'OBS sans ouvrir OBS : un clic pour changer ce que voient les spectateurs,
// l'image de la scène à arranger à la souris, l'écran à montrer et le son.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, launchObs, obsSource, send, sendObs, useObs } from '../../core/api'
import type { ObsChoice, ObsItem, ObsScene, ObsSound, ObsState } from '../../core/types'
import { ChallengeStudio } from './ChallengeStudio'
import { AddItem, SceneItems } from './SceneItems'
import { IconCross, IconMic, IconSpeaker } from './sceneIcons'
import { sideMode, templates, type SideMode } from './scenes'
import { FavoriteStar } from './LivePlan'
import { setMini, useMini, watchStage } from './mini'
import { SceneStage } from './SceneStage'
import { useObsVideo } from './useObsVideo'
import { useShot } from './useShots'

export function ScenesPanel() {
  const { data, reload } = useObs()
  const mini = useMini()
  if (!data) return null
  return (
    <Card anchor="obs-scenes" title="Scènes OBS" className="mt scenes-panel" action={data.connected && <>
      <span className="muted">{data.streaming ? 'en direct' : 'OBS branché'}</span>
      <button type="button" className="button button-sm" aria-pressed={mini.on} onClick={() => setMini({ on: !mini.on })}>{mini.on ? 'Ne plus garder en petit' : 'Garder en petit'}</button>
    </>}>
      {data.connected && mini.on && <p className="muted small mini-hint">Change de page : ton live te suit en petit. Glisse-le dans le coin que tu veux, tire son bord pour l’agrandir.</p>}
      {data.connected ? <Scenes obs={data} reload={reload} /> : <ConnectObs error={data.error} running={data.running} onDone={reload} />}
    </Card>
  )
}

function Scenes({ obs, reload }: { obs: ObsState; reload: () => void }) {
  const [editing, setEditing] = useState('')
  const [item, setItem] = useState<number | null>(null)
  const [modes, setModes] = useState<Record<string, SideMode>>({}) // choix « Couper / Étirer », par source
  const [adding, setAdding] = useState(false)
  const [missing, setMissing] = useState<string[]>([])
  const show = useAction(reload)
  const place = useAction(reload)
  const del = useAction()
  const star = useAction(reload)
  // Sans choix, on travaille sur la scène affichée.
  const scene = obs.scenes.find((s) => s.name === editing) ?? obs.scenes.find((s) => s.name === obs.current) ?? obs.scenes[0]
  // La caméra virtuelle montre la scène affichée : pour une autre, les images prises une à une suffisent.
  const live = scene?.name === obs.current
  const video = useObsVideo(obs.video && live, obs.streaming)
  const side = (i: ObsItem) => modes[i.name] ?? sideMode(i)
  const edit = (name: string) => { setEditing(name); setItem(null) }
  const removeScene = (name: string) => del.run(async () => {
    await sendObs('DELETE', `/scenes?scene=${encodeURIComponent(name)}`)
    if (scene?.name === name) edit('')
    reload()
  })
  const canvas = { ratio: obs.width / obs.height || 16 / 9, height: obs.height || 1080 }
  const chosen = scene?.items.find((i) => i.id === item)
  const fresh = obs.scenes.every((s) => s.items.length === 0) // OBS tout neuf

  return (
    <>
      <p className="scenes-help">Clique sur une scène pour la montrer à tes spectateurs. « Modifier » la prépare sans l’afficher. L’étoile la garde en favorite, pour préparer ton prochain live en une phrase.</p>
      {fresh && <StarterPack onDone={(missing) => { setMissing(missing); reload() }} />}
      {missing.length > 0 && <p className="notice small">Tes scènes sont prêtes, mais il manque quelque chose. {missing.join(' · ')} <button type="button" className="linkbtn" onClick={() => setMissing([])}>OK</button></p>}
      <ul className="scene-strip">
        {obs.scenes.map((s) => (
          <SceneTile key={s.name} scene={s} current={s.name === obs.current} streaming={obs.streaming} editing={s.name === scene?.name} ratio={obs.width / obs.height || 16 / 9} busy={show.busy}
            onShow={() => { edit(s.name); if (s.name !== obs.current) show.run(() => sendObs('POST', '/switch', { scene: s.name })) }} onEdit={() => edit(s.name)}
            star={<FavoriteStar name={s.name} on={obs.favorites.includes(s.name)} busy={star.busy} onToggle={() => void star.run(() => sendObs('PUT', '/favorite', { scene: s.name, on: !obs.favorites.includes(s.name) }))} />}
            locked={whyKept(s, obs)} removing={del.busy} onRemove={() => removeScene(s.name)} />
        ))}
        <li><button type="button" className="scene-new" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>{adding ? 'Annuler' : '+ Nouvelle scène'}</button></li>
      </ul>
      {show.msg && !show.msg.ok && <p className="accent-text-warn small">{show.msg.text}</p>}
      {star.msg && !star.msg.ok && <p className="accent-text-warn small">{star.msg.text}</p>}
      {del.msg && !del.msg.ok && <p className="accent-text-warn small">{del.msg.text}</p>}
      {adding && <NewScene onDone={(name) => { setAdding(false); edit(name); reload() }} />}

      {scene && (
        <section className="scene-work">
          <SceneHead key={scene.name} scene={scene} obs={obs} onRenamed={(n) => { edit(n); reload() }} removing={del.busy} onRemove={() => removeScene(scene.name)} />
          <div className="scene-grid">
            <div>
              <div ref={watchStage}><SceneStage streaming={obs.streaming} video={live ? video : null} scene={scene} ratio={obs.width / obs.height || 16 / 9} selected={item} onSelect={setItem} side={side}
                onPlace={(id, at) => place.run(() => sendObs('PUT', '/items', { scene: scene.name, id, ...at })).then(() => new Promise((r) => setTimeout(r, 250)))} /></div>
              {place.msg && !place.msg.ok
                ? <p className="accent-text-warn small">{place.msg.text}</p>
                : <p className="muted small stage-tip">Glisse un élément pour le déplacer. Tire un coin pour l’agrandir, ou un côté pour changer seulement sa largeur ou sa hauteur.{isLive && <> <button type="button" className="linkbtn" title="Ouvre une fenêtre d’OBS avec cette scène" onClick={() => place.run(() => sendObs('POST', '/projector', { scene: scene.name }))}>Ouvrir l’aperçu en grand</button></>}{video.on && <> · <button type="button" className="linkbtn" onClick={video.turnOff}>Couper la vidéo fluide</button></>}</p>}
              {video.offered && (
                <div className="video-offer">
                  <button type="button" className="button button-primary button-sm" onClick={video.turnOn}>Passer en vidéo fluide</button>
                  <p className="muted small"><b>Vidéo plus fluide et de meilleure qualité, sans quitter Hune.</b> Ton navigateur va demander l’accès à la caméra : clique sur « Autoriser ». Hune ne garde que la vidéo d’OBS ; ta webcam peut s’allumer une seconde, la première fois.</p>
                </div>
              )}
              {video.error && <p className="accent-text-warn small">{video.error}</p>}
              {chosen?.kind === 'challenge' && <ChallengeStudio item={chosen} canvas={canvas} onPlace={(c) => sendObs('PUT', '/items', { scene: scene.name, id: chosen.id, ...c }).then(reload)} />}
              <AddItem scene={scene.name} kinds={obs.kinds} onAdded={(id) => { setItem(id); reload() }} />
            </div>
            <SceneItems scene={scene} cuts={obs.cuts} canvas={canvas} streaming={obs.streaming} side={side} onSide={(name, m) => setModes((all) => ({ ...all, [name]: m }))} selected={item} onSelect={setItem} onChange={reload} />
          </div>
        </section>
      )}
      <Sounds obs={obs} onChange={reload} />
      {obs.window && <ObsWindow obs={obs} onChange={reload} />}
    </>
  )
}

/** OBS travaille derrière Hune : sa fenêtre se montre ou se cache d'ici, sans couper le live */
function ObsWindow({ obs, onChange }: { obs: ObsState; onChange: () => void }) {
  const act = useAction(onChange)
  const hidden = obs.window === 'hidden'
  return (
    <section className="obs-window" data-anchor="obs-window">
      <p className="muted small">{hidden ? 'OBS est caché près de l’horloge. Tu gères tout d’ici.' : 'La fenêtre d’OBS est ouverte. Tu peux la cacher, même en live.'}</p>
      <div className="row-buttons">
        <button type="button" className="button button-sm" disabled={act.busy} onClick={() => act.run(() => sendObs('POST', '/window', { show: hidden }))}>{hidden ? 'Afficher OBS' : 'Cacher OBS'}</button>
        <button type="button" className="button button-sm" disabled={act.busy || obs.streaming || !isLive} title={obs.streaming ? 'Arrête d’abord ton live' : undefined} onClick={() => act.run(() => sendObs('POST', '/quit', {}))}>Fermer OBS</button>
      </div>
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </section>
  )
}

/** Pourquoi une scène ne peut pas être supprimée maintenant ('' : elle peut l'être) */
function whyKept(scene: ObsScene, obs: ObsState) {
  if (obs.scenes.length < 2) return 'OBS garde toujours au moins une scène'
  if (obs.streaming && scene.name === obs.current) return 'Tes spectateurs la voient : montre d’abord une autre scène'
  return ''
}

function SceneTile({ scene, current, streaming, editing, ratio, busy, onShow, onEdit, star, locked, removing, onRemove }: {
  scene: ObsScene; current: boolean; streaming: boolean; editing: boolean; ratio: number; busy: boolean; onShow: () => void; onEdit: () => void
  star: ReactNode; locked: string; removing: boolean; onRemove: () => void
}) {
  const [asking, setAsking] = useState(false)
  const image = useShot(scene.name, 320, current && !streaming ? 1_000 : current ? 3_000 : 15_000, scene)
  return (
    <li className={`scene-tile${current ? ' is-current' : ''}${editing ? ' is-editing' : ''}`}>
      <button type="button" className="scene-shot" style={{ aspectRatio: ratio }} aria-pressed={current} aria-label={`Montrer ${scene.name}`} disabled={busy} onClick={onShow}>
        {image && <img src={image} alt="" draggable={false} />}
        {current && <span className="scene-badge">{streaming && <span className="status-dot" aria-hidden />}{streaming ? 'en direct' : 'affichée'}</span>}
      </button>
      {!asking && star}
      {asking ? (
        <div className="scene-ask" style={{ aspectRatio: ratio }}>
          <span>Supprimer cette scène ?</span>
          <div><button type="button" className="button button-sm is-armed" autoFocus disabled={removing} onClick={onRemove}>Supprimer</button><button type="button" className="button button-sm" onClick={() => setAsking(false)}>Non</button></div>
        </div>
      ) : <button type="button" className="scene-cross" disabled={!!locked} title={locked || 'Supprimer la scène'} aria-label={`Supprimer la scène ${scene.name}`} onClick={() => setAsking(true)}><IconCross /></button>}
      <div className="scene-tile-foot"><b title={scene.name}>{scene.name}</b><button type="button" className="linkbtn small muted" onClick={onEdit}>Modifier</button></div>
    </li>
  )
}

function SceneHead({ scene, obs, onRenamed, removing, onRemove }: { scene: ObsScene; obs: ObsState; onRenamed: (name: string) => void; removing: boolean; onRemove: () => void }) {
  const [name, setName] = useState<string | null>(null)
  const [armed, setArmed] = useState(false)
  const act = useAction()
  const current = scene.name === obs.current
  const locked = whyKept(scene, obs)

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
            <button type="button" className={`button button-sm${armed ? ' is-armed' : ''}`} disabled={!!locked || removing} title={locked || undefined} onBlur={() => setArmed(false)}
              onClick={() => (armed ? onRemove() : setArmed(true))}>{armed ? 'Oui, supprimer' : 'Supprimer'}</button>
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
      <div><b>Tes scènes sont vides</b><p className="muted small">Pars avec cinq scènes toutes prêtes : Ça commence, En jeu, Discussion, Pause et Fin. Tu changes ensuite ce que tu veux.</p></div>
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

const deviceTitle = { mic: 'Quel micro ?', desktop: 'Quelle sortie tes spectateurs entendent ?', media: '' }

/** Micro, casque ou enceintes : la liste est relue à chaque ouverture, pour voir un casque qu'on vient de brancher */
function DevicePicker({ sound, onPick }: { sound: ObsSound; onPick: (value: string | number) => Promise<unknown> }) {
  const [choices, setChoices] = useState<ObsChoice[]>([])
  const load = () => obsSource(sound.name).then((s) => setChoices(s.choices)).catch(() => {})
  useEffect(() => {
    let cancelled = false
    obsSource(sound.name).then((s) => { if (!cancelled) setChoices(s.choices) }).catch(() => {})
    return () => { cancelled = true }
  }, [sound.name])
  if (choices.length === 0) return null
  const current = choices.findIndex((c) => c.current)
  return (
    <label className="sound-device"><span className="muted small">{deviceTitle[sound.kind]}</span>
    <select className="input" value={current} onFocus={load}
      onChange={(e) => { const c = choices[Number(e.target.value)]; setChoices(choices.map((x) => ({ ...x, current: x === c }))); onPick(c.value).finally(load) }}>
      {current < 0 && <option value={-1}>Débranché</option>}
      {choices.map((c, i) => <option key={String(c.value)} value={i}>{c.label}{c.detail && ` (${c.detail})`}</option>)}
    </select></label>
  )
}

function SoundRow({ sound, run }: { sound: ObsSound; run: (c: { muted?: boolean; volume?: number; device?: string | number }) => Promise<unknown> }) {
  const [draft, setDraft] = useState<number | null>(null) // pendant qu'on tire le curseur
  const commit = () => { if (draft !== null) run({ volume: draft }).finally(() => setDraft(null)) }
  const Icon = sound.kind === 'mic' ? IconMic : IconSpeaker
  const volume = draft ?? sound.volume
  return (
    <li className={sound.muted ? 'is-muted' : ''}>
      <button type="button" className="icon-button" aria-pressed={sound.muted} title={sound.muted ? 'Remettre le son' : 'Couper le son'} aria-label={`${sound.muted ? 'Remettre' : 'Couper'} ${sound.name}`} onClick={() => run({ muted: !sound.muted })}><Icon off={sound.muted} /></button>
      <span className="sound-name">{sound.name}</span>
      <input type="range" min={0} max={100} value={volume} aria-label={`Volume ${sound.name}`} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
      <span className="small muted">{sound.muted ? 'coupé' : `${volume} %`}</span>
      {sound.kind !== 'media' && <DevicePicker sound={sound} onPick={(device) => run({ device })} />}
    </li>
  )
}

function ConnectObs({ error, running, onDone }: { error: string; running: boolean; onDone: () => void }) {
  const [addr, setAddr] = useState('localhost:4455')
  const [password, setPassword] = useState('')
  const auto = useAction(onDone)
  const manual = useAction(onDone)
  const [message, setMessage] = useState('')
  const [doing, setDoing] = useState('')
  const go = (what: 'connect' | 'launch' | 'show') => { setMessage(''); setDoing(what); auto.run(async () => { setMessage(what === 'connect' ? (await sendObs<{ message: string }>('POST', '/connect')).message : await launchObs(what === 'show')) }) }
  const busy = (what: string) => auto.busy && doing === what
  return (
    <div className="scene-connect">
      <p>Pilote tout ton live d’ici : change de scène, montre le bon écran, place ta webcam à la souris.</p>
      <div className="row-buttons">
        {running
          ? <button type="button" className="button button-primary" disabled={auto.busy} onClick={() => go('connect')}>{busy('connect') ? 'Branchement…' : 'Brancher OBS'}</button>
          : <>
              <button type="button" className="button button-primary" disabled={auto.busy} onClick={() => go('launch')}>{busy('launch') ? 'Ouverture…' : 'Lancer OBS'}</button>
              <button type="button" className="button" disabled={auto.busy} onClick={() => go('show')}>{busy('show') ? 'Ouverture…' : 'Lancer avec sa fenêtre'}</button>
            </>}
      </div>
      <p className="muted small">{running ? 'Un clic, rien à recopier : Hune lit le mot de passe d’OBS sur ce PC et active la liaison s’il le faut.' : 'OBS travaille en coulisses, caché près de l’horloge. Hune s’y branche tout seul.'}</p>
      {message ? <p className="small">{message}</p> : auto.msg && !auto.msg.ok ? <p className="accent-text-warn small">{auto.msg.text}</p> : error && <p className="muted small">{running ? `État : ${error}` : 'OBS est fermé sur ce PC.'}</p>}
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
