// Ce que montre la scène, du premier plan vers le fond : montrer, cacher, choisir l'écran, placer, ajouter.
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { IconArrowDown, IconArrowUp } from '../../components/icons'
import { useAction } from '../../components/useAction'
import { obsSource, sendObs } from '../../core/api'
import type { ObsChoice, ObsCut, ObsItem, ObsItemChange, ObsKind, ObsRect, ObsScene, ObsSource } from '../../core/types'
import { IconCross, IconEye, KindIcon } from './sceneIcons'
import { BehindForm } from './BehindForm'
import { ChallengeEditor } from './ChallengeEditor'
import { DelayedColor } from './LookControls'
import { ChatLookForm, DecorForm } from './SceneLooks'
import { addHelp, challengePlaces, chatPlaces, isCut, isPage, kindLabels, textColors, places, screenMap, wholeImage, type SideMode } from './scenes'

const choiceTitle: Partial<Record<ObsKind, string>> = { screen: 'Quel écran montrer ?', game: 'Quel jeu ?', window: 'Quelle fenêtre ?', webcam: 'Quelle caméra ?' }

interface Canvas { ratio: number; height: number }

export function SceneItems({ scene, cuts, canvas, streaming, side, onSide, selected, onSelect, onChange }: {
  scene: ObsScene; cuts: ObsCut[]; canvas: Canvas; streaming: boolean; side: (i: ObsItem) => SideMode; onSide: (name: string, m: SideMode) => void; selected: number | null; onSelect: (id: number | null) => void; onChange: () => void
}) {
  const act = useAction(onChange)
  const change = (id: number, c: ObsItemChange) => act.run(() => sendObs('PUT', '/items', { scene: scene.name, id, ...c }))
  const { gone, remove, undo } = useRemoval(onChange)
  const items = scene.items.filter((i) => !gone || gone.scene !== scene.name || gone.id !== i.id)

  return (
    <div className="scene-side">
      <h3>Dans cette scène</h3>
      {items.length === 0 && <p className="muted small">Cette scène est vide. Ajoute ce que tes spectateurs doivent voir.</p>}
      <ul className="scene-items">
        {items.map((it, n) => {
          const open = selected === it.id
          return (
            <li key={it.id} className={`${open ? 'is-open' : ''}${it.visible ? '' : ' is-hidden'}`}>
              <div className="scene-item">
                <button type="button" className="scene-item-main" aria-expanded={open} onClick={() => onSelect(open ? null : it.id)}>
                  <KindIcon kind={it.kind} /><span>{it.name}</span>
                </button>
                <button type="button" className="icon-button" disabled={n === 0 || act.busy} title="Mettre devant" aria-label={`Mettre ${it.name} devant`} onClick={() => change(it.id, { move: 1 })}><IconArrowUp /></button>
                <button type="button" className="icon-button" disabled={n === items.length - 1 || act.busy} title="Mettre derrière" aria-label={`Mettre ${it.name} derrière`} onClick={() => change(it.id, { move: -1 })}><IconArrowDown /></button>
                <button type="button" className="icon-button" disabled={act.busy} title={it.visible ? 'Cacher' : 'Montrer'} aria-label={`${it.visible ? 'Cacher' : 'Montrer'} ${it.name}`} aria-pressed={it.visible} onClick={() => change(it.id, { visible: !it.visible })}><IconEye off={!it.visible} /></button>
                <button type="button" className="icon-button" disabled={act.busy} title="Retirer de la scène" aria-label={`Retirer ${it.name} de la scène`} onClick={() => { if (open) onSelect(null); act.run(() => remove(scene.name, it)) }}><IconCross /></button>
              </div>
              {open && <ItemEditor key={it.name} item={it} cuts={cuts} canvas={canvas} streaming={streaming} side={side(it)} onSide={(m) => onSide(it.name, m)} busy={act.busy} change={(c) => change(it.id, c)} />}
            </li>
          )
        })}
      </ul>
      {gone && <p className="scene-undo small" role="status"><span>« {gone.name} » retiré.</span> <button type="button" className="linkbtn" disabled={act.busy} onClick={() => act.run(undo)}>Annuler</button></p>}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </div>
  )
}

interface Removed { scene: string; id: number; name: string; visible: boolean }

/**
 * Retirer en un clic, avec un droit à l'erreur : l'élément est caché tout de suite,
 * et vraiment supprimé d'OBS 6 secondes plus tard si on n'a pas annulé.
 */
function useRemoval(onChange: () => void) {
  const [gone, setGone] = useState<Removed | null>(null)
  const waiting = useRef<{ item: Removed; timer: ReturnType<typeof setTimeout> } | null>(null)
  const reload = useRef(onChange)
  useEffect(() => { reload.current = onChange })

  const commit = async () => {
    const w = waiting.current
    if (!w) return
    clearTimeout(w.timer)
    waiting.current = null
    await sendObs('DELETE', `/items?scene=${encodeURIComponent(w.item.scene)}&id=${w.item.id}`).catch(() => {}) // déjà parti d'OBS
  }
  useEffect(() => () => { void commit() }, []) // page quittée : on termine

  return {
    gone,
    remove: async (scene: string, it: ObsItem) => {
      await commit()
      if (it.visible) await sendObs('PUT', '/items', { scene, id: it.id, visible: false })
      const item = { scene, id: it.id, name: it.name, visible: it.visible }
      const timer = setTimeout(() => { commit().then(() => { setGone((g) => (g === item ? null : g)); reload.current() }) }, 6000)
      waiting.current = { item, timer }
      setGone(item)
    },
    undo: async () => {
      const w = waiting.current
      if (!w) return
      clearTimeout(w.timer)
      waiting.current = null
      if (w.item.visible) await sendObs('PUT', '/items', { scene: w.item.scene, id: w.item.id, visible: true })
      setGone(null)
    },
  }
}

function ItemEditor({ item, cuts, canvas, streaming, side, onSide, busy, change }: { item: ObsItem; cuts: ObsCut[]; canvas: Canvas; streaming: boolean; side: SideMode; onSide: (m: SideMode) => void; busy: boolean; change: (c: ObsItemChange) => Promise<boolean> }) {
  const [src, setSrc] = useState<ObsSource | null>(null)
  const [version, setVersion] = useState(0)
  const hasSource = !['scene', 'group', 'chat', 'challenge'].includes(item.kind)
  const whole = !isPage(item) && (item.stretched || isCut(item.crop)) ? wholeImage(item, canvas.ratio) : null

  useEffect(() => {
    if (!hasSource) return
    let cancelled = false
    obsSource(item.name).then((s) => { if (!cancelled) setSrc(s) }).catch(() => {})
    return () => { cancelled = true }
  }, [item.name, hasSource, version])

  // Choisir montre l'élément : il est ajouté caché, pour ne jamais diffuser le mauvais écran.
  const choose = async (c: ObsChoice) => { if (await change({ choice: c.value, visible: true })) setVersion((v) => v + 1) }
  const near = (r: ObsRect) => item.rect !== null && Math.abs(item.rect.x + item.rect.w / 2 - r.x - r.w / 2) + Math.abs(item.rect.y + item.rect.h / 2 - r.y - r.h / 2) < 0.02 && Math.abs(Math.max(item.rect.w / r.w, item.rect.h / r.h) - 1) < 0.02

  return (
    <div className="scene-edit">
      {src && src.choices.length > 0 && (
        <div>
          <div className="scene-edit-head">
            <p className="stat-label">{choiceTitle[item.kind]}</p>
            <button type="button" className="linkbtn small muted" onClick={() => setVersion((v) => v + 1)}>Actualiser</button>
          </div>
          {item.kind === 'screen' && src.choices.length > 1 && src.choices.every((c) => c.screen)
            ? <ScreenPicker choices={src.choices} busy={busy} onPick={choose} />
            : (
              <ul className="scene-choices">
                {src.choices.map((c) => (
                  <li key={String(c.value)}><button type="button" className={c.current ? 'is-on' : ''} aria-pressed={c.current} disabled={busy} onClick={() => choose(c)}><b>{c.label}</b>{c.detail && <span className="muted small">{c.detail}</span>}</button></li>
                ))}
              </ul>
            )}
          {item.shared.length > 0 && <p className="muted small">Aussi dans : {item.shared.join(', ')}. Le changement s’y applique aussi.</p>}
        </div>
      )}
      {src && item.kind === 'text' && <FieldForm key={`t${src.text}`} label="Texte" value={src.text} busy={busy} onSave={async (text) => { if (await change({ text })) setVersion((v) => v + 1) }} />}
      {src && item.kind === 'text' && <ColorPicker value={src.color} busy={busy} onPick={async (color) => { if (await change({ color })) setVersion((v) => v + 1) }} />}
      {src && item.kind === 'web' && <FieldForm key={`u${src.url}`} label="Adresse de la page" value={src.url} busy={busy} onSave={async (url) => { if (await change({ url })) setVersion((v) => v + 1) }} />}
      {item.chat && <ChatLookForm look={item.chat} height={canvas.height} streaming={streaming} busy={busy} onChange={(chat) => change({ chat })} />}
      {item.kind === 'challenge' && <ChallengeEditor />}
      {item.decor && <DecorForm item={item} decor={item.decor} canvas={canvas.ratio} busy={busy} change={change} />}
      {item.kind === 'webcam' && item.decor && cuts.length > 0 && <BehindForm item={item} cuts={cuts} busy={busy} change={change} />}
      {item.kind !== 'audio' && item.kind !== 'color' && (
        <div>
          <p className="stat-label">Place</p>
          <div className="place-grid">
            {(item.chat ? chatPlaces : item.kind === 'challenge' ? challengePlaces : places).map((p) => (
              <button key={p.id} type="button" className={near(p.rect) ? 'is-on' : ''} title={p.label} aria-label={p.label} disabled={busy} onClick={() => change({ rect: p.rect, stretch: false })}>
                <i style={{ left: `${p.rect.x * 100}%`, top: `${p.rect.y * 100}%`, width: `${p.rect.w * 100}%`, height: `${p.rect.h * 100}%` }} />
              </button>
            ))}
          </div>
          {item.rect === null && <p className="muted small">Cet élément est tourné dans OBS : choisir une place le remet droit.</p>}
        </div>
      )}
      {!isPage(item) && item.rect && item.kind !== 'color' && (
        <div>
          <p className="stat-label">Quand tu tires un côté</p>
          <div className="chip-row">
            {([['crop', 'Couper l’image'], ['stretch', 'Étirer l’image']] as [SideMode, string][]).map(([m, label]) => <button key={m} type="button" className={`button button-sm${side === m ? ' is-on' : ''}`} aria-pressed={side === m} onClick={() => onSide(m)}>{label}</button>)}
          </div>
          <p className="muted small">{side === 'crop' ? 'Rien n’est déformé : le bord cache ou montre une partie de l’image.' : 'Toute l’image reste visible, mais elle se déforme.'}</p>
          {whole && <button type="button" className="linkbtn small" disabled={busy} onClick={() => change(whole)}>Remettre l’image entière</button>}
        </div>
      )}
    </div>
  )
}

/** Les écrans dessinés à leur vraie place sur le bureau */
function ScreenPicker({ choices, busy, onPick }: { choices: ObsChoice[]; busy: boolean; onPick: (c: ObsChoice) => void }) {
  const map = screenMap(choices.map((c) => c.screen as ObsRect))
  return (
    <div className="screen-map" style={{ aspectRatio: map.ratio }}>
      {choices.map((c, i) => {
        const b = map.boxes[i]
        return (
          <button key={String(c.value)} type="button" className={c.current ? 'is-on' : ''} aria-pressed={c.current} disabled={busy} title={c.detail} onClick={() => onPick(c)}
            style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` }}>
            <span><b>{c.label.replace(/^Écran (de |du )?|^Screen on the | screen$/, '').replace(/^./, (l) => l.toUpperCase())}</b><small>{c.detail.split(' · ').pop()}</small></span>
          </button>
        )
      })}
    </div>
  )
}

/** Quelques couleurs prêtes, ou n'importe laquelle avec la palette du système */
function ColorPicker({ value, busy, onPick }: { value: string; busy: boolean; onPick: (c: string) => void }) {
  return (
    <div>
      <p className="stat-label">Couleur</p>
      <div className="chip-row">
        {textColors.map((c) => <button key={c.value} type="button" className={`color-dot${value === c.value ? ' is-on' : ''}`} style={{ background: c.value }} title={c.label} aria-label={c.label} aria-pressed={value === c.value} disabled={busy} onClick={() => onPick(c.value)} />)}
        <DelayedColor value={value} onPick={onPick} />
      </div>
    </div>
  )
}

function FieldForm({ label, value, busy, onSave }: { label: string; value: string; busy: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  return (
    <form className="scene-field" onSubmit={(e) => { e.preventDefault(); onSave(v.trim()) }}>
      <label className="stat-label">{label}<input className="input" value={v} maxLength={500} onChange={(e) => setV(e.target.value)} /></label>
      <button type="submit" className="button button-sm" disabled={busy || !v.trim() || v.trim() === value}>Changer</button>
    </form>
  )
}

/** « Ajouter » : un bouton par genre, puis la question qui va avec */
export function AddItem({ scene, kinds, onAdded }: { scene: string; kinds: ObsKind[]; onAdded: (id: number) => void }) {
  const [asking, setAsking] = useState<ObsKind | null>(null)
  const [value, setValue] = useState('')
  const act = useAction()

  const add = (body: { kind: ObsKind; text?: string; url?: string; image?: string }) =>
    act.run(async () => {
      const r = await sendObs<{ id: number }>('POST', '/items', { scene, ...body })
      setAsking(null)
      setValue('')
      onAdded(r.id)
    })

  function pickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    act.run(async () => {
      if (file.size > 10 * 1024 * 1024) throw new Error('Image trop lourde : 10 Mo au plus.')
      const reader = new FileReader()
      const data = await new Promise<string>((ok, ko) => { reader.onload = () => ok(String(reader.result)); reader.onerror = () => ko(new Error('Image illisible.')); reader.readAsDataURL(file) })
      const r = await sendObs<{ id: number }>('POST', '/items', { scene, kind: 'image', image: data.slice(data.indexOf(',') + 1) })
      onAdded(r.id)
    })
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (asking === 'text') add({ kind: 'text', text: value.trim() })
    else if (asking === 'web') add({ kind: 'web', url: value.trim() })
  }

  return (
    <div className="scene-add">
      <h3>Ajouter</h3>
      <div className="add-grid">
        {kinds.map((k) => k === 'image'
          ? <label key={k} className="add-opt" title={addHelp[k]}><KindIcon kind={k} />{kindLabels[k]}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={act.busy} onChange={pickImage} /></label>
          : <button key={k} type="button" className={`add-opt${asking === k ? ' is-on' : ''}`} title={addHelp[k]} disabled={act.busy}
              onClick={() => { if (k === 'text' || k === 'web') { setAsking(asking === k ? null : k); setValue('') } else { setAsking(null); add({ kind: k }) } }}><KindIcon kind={k} />{kindLabels[k]}</button>)}
      </div>
      {asking && (
        <form className="scene-field" onSubmit={submit}>
          <label className="stat-label">{asking === 'text' ? 'Ton texte' : 'Adresse de la page'}
            <input className="input" autoFocus value={value} maxLength={asking === 'text' ? 500 : 1900} type={asking === 'web' ? 'url' : 'text'} placeholder={asking === 'web' ? 'https://streamelements.com/overlay/…' : 'Je reviens dans 5 minutes'} onChange={(e) => setValue(e.target.value)} />
          </label>
          <button type="submit" className="button button-primary button-sm" disabled={act.busy || !value.trim()}>Ajouter</button>
        </form>
      )}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </div>
  )
}
