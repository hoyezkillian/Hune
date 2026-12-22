// Ce que montre la scène, du premier plan vers le fond : montrer, cacher, choisir l'écran, placer, ajouter.
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { IconArrowDown, IconArrowUp } from '../../components/icons'
import { useAction } from '../../components/useAction'
import { obsSource, sendObs } from '../../core/api'
import type { ObsChoice, ObsItem, ObsItemChange, ObsKind, ObsRect, ObsScene, ObsSource } from '../../core/types'
import { IconEye, KindIcon } from './sceneIcons'
import { addHelp, kindLabels, places, screenMap } from './scenes'

const choiceTitle: Partial<Record<ObsKind, string>> = { screen: 'Quel écran montrer ?', game: 'Quel jeu ?', window: 'Quelle fenêtre ?', webcam: 'Quelle caméra ?' }

export function SceneItems({ scene, selected, onSelect, onChange }: {
  scene: ObsScene; selected: number | null; onSelect: (id: number | null) => void; onChange: () => void
}) {
  const act = useAction(onChange)
  const change = (id: number, c: ObsItemChange) => act.run(() => sendObs('PUT', '/items', { scene: scene.name, id, ...c }))

  return (
    <div className="scene-side">
      <h3>Dans cette scène</h3>
      {scene.items.length === 0 && <p className="muted small">Cette scène est vide. Ajoute ce que tes spectateurs doivent voir.</p>}
      <ul className="scene-items">
        {scene.items.map((it, n) => {
          const open = selected === it.id
          return (
            <li key={it.id} className={`${open ? 'is-open' : ''}${it.visible ? '' : ' is-hidden'}`}>
              <div className="scene-item">
                <button type="button" className="scene-item-main" aria-expanded={open} onClick={() => onSelect(open ? null : it.id)}>
                  <KindIcon kind={it.kind} /><span>{it.name}</span>
                </button>
                <button type="button" className="icon-button" disabled={n === 0 || act.busy} title="Mettre devant" aria-label={`Mettre ${it.name} devant`} onClick={() => change(it.id, { move: 1 })}><IconArrowUp /></button>
                <button type="button" className="icon-button" disabled={n === scene.items.length - 1 || act.busy} title="Mettre derrière" aria-label={`Mettre ${it.name} derrière`} onClick={() => change(it.id, { move: -1 })}><IconArrowDown /></button>
                <button type="button" className="icon-button" disabled={act.busy} title={it.visible ? 'Cacher' : 'Montrer'} aria-label={`${it.visible ? 'Cacher' : 'Montrer'} ${it.name}`} aria-pressed={it.visible} onClick={() => change(it.id, { visible: !it.visible })}><IconEye off={!it.visible} /></button>
              </div>
              {open && <ItemEditor key={it.name} scene={scene.name} item={it} busy={act.busy} change={(c) => change(it.id, c)}
                remove={() => act.run(() => sendObs('DELETE', `/items?scene=${encodeURIComponent(scene.name)}&id=${it.id}`)).then((ok) => { if (ok) onSelect(null) })} />}
            </li>
          )
        })}
      </ul>
      {act.msg && !act.msg.ok && <p className="accent-text-warn small">{act.msg.text}</p>}
    </div>
  )
}

function ItemEditor({ scene, item, busy, change, remove }: {
  scene: string; item: ObsItem; busy: boolean; change: (c: ObsItemChange) => Promise<boolean>; remove: () => void
}) {
  const [src, setSrc] = useState<ObsSource | null>(null)
  const [version, setVersion] = useState(0)
  const [armed, setArmed] = useState(false)
  const hasSource = !['scene', 'group'].includes(item.kind)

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
      {src && item.kind === 'web' && <FieldForm key={`u${src.url}`} label="Adresse de la page" value={src.url} busy={busy} onSave={async (url) => { if (await change({ url })) setVersion((v) => v + 1) }} />}
      {item.kind !== 'audio' && item.kind !== 'color' && (
        <div>
          <p className="stat-label">Place</p>
          <div className="place-grid">
            {places.map((p) => (
              <button key={p.id} type="button" className={near(p.rect) ? 'is-on' : ''} title={p.label} aria-label={p.label} disabled={busy} onClick={() => change({ rect: p.rect })}>
                <i style={{ left: `${p.rect.x * 100}%`, top: `${p.rect.y * 100}%`, width: `${p.rect.w * 100}%`, height: `${p.rect.h * 100}%` }} />
              </button>
            ))}
          </div>
          {item.rect === null && <p className="muted small">Cet élément est tourné dans OBS : choisir une place le remet droit.</p>}
        </div>
      )}
      <button type="button" className={`button button-sm${armed ? ' is-armed' : ''}`} disabled={busy} onClick={() => (armed ? remove() : setArmed(true))} onBlur={() => setArmed(false)}>
        {armed ? `Oui, retirer de « ${scene} »` : 'Retirer de la scène'}
      </button>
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
            <span><b>{c.label.replace(/^Écran (de |du )?/, '').replace(/^./, (l) => l.toUpperCase())}</b><small>{c.detail.split(' · ').pop()}</small></span>
          </button>
        )
      })}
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
