// Composer le panneau de défi : on part d'un modèle, on ajoute des blocs, on les glisse où on veut,
// au besoin sur sa propre image. Le dessin est celui que verront les viewers (panelDraw.ts).
import { useEffect, useMemo, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { useAction } from '../../components/useAction'
import { pressChallenge, readChallengePicture, setChallenge, setChallengePicture, useChallenge } from '../../core/api'
import type { Challenge, ChallengeBlock, ChallengeBlockKind, ChallengeCounter, ChallengeFont, ChallengePatch, ObsItem, ObsItemChange, ObsRect } from '../../core/types'
import { loadFonts } from '../editor/fonts'
import { Field, NumberField } from './ChallengeEditor'
import { addable, applyTemplate, block, fitPicture, freeSpot, freeze, inside, kindNames, namedCounter, needsGames, readyCounters, slide, stretchBox, templates, withCounters } from './challengeBlocks'
import { Colors, Slider } from './LookControls'
import { drawChallengePanel, fontFace } from './panelDraw'
import { pickFile, wholePicture } from './pictures'

type Step = Pick<Challenge, 'blocks' | 'counters' | 'look'>

/** Une image de jeu introuvable laisse voir les initiales dessinées dessous. */
const hideBroken = (e: HTMLDivElement | null) => {
  const hide = (ev: Event) => { if (ev.target instanceof SVGImageElement) ev.target.remove() }
  e?.addEventListener('error', hide, true)
  return () => e?.removeEventListener('error', hide, true)
}

const lettersWaiting = (l: () => void) => { document.fonts?.addEventListener('loadingdone', l); return () => document.fonts?.removeEventListener('loadingdone', l) }
let fontsSeen = 0
if (typeof document !== 'undefined') document.fonts?.addEventListener('loadingdone', () => { fontsSeen++ })

function usePicture(id: string) {
  const [got, setGot] = useState({ id: '', image: '' })
  useEffect(() => {
    if (!id) return
    let cancelled = false
    readChallengePicture().then((image) => { if (!cancelled) setGot({ id, image }) }).catch(() => {})
    return () => { cancelled = true }
  }, [id])
  return got.id === id ? got.image : ''
}

export function ChallengeStudio({ item, canvas, onPlace }: { item: ObsItem; canvas: { ratio: number; height: number }; onPlace: (c: ObsItemChange) => Promise<unknown> }) {
  const { data, reload } = useChallenge()
  const act = useAction(reload)
  const [chosen, setChosen] = useState('')
  const [past, setPast] = useState<Step[]>([])
  const [draft, setDraft] = useState<ChallengeBlock[] | null>(null) // pendant un geste
  const picture = usePicture(data?.picture.id ?? '')
  const fonts = useSyncExternalStore(lettersWaiting, () => fontsSeen)
  useEffect(loadFonts, [])

  const rect = item.rect ?? { x: 0, y: 0, w: 0.4, h: 0.36 }
  const width = rect.w * canvas.height * canvas.ratio, height = rect.h * canvas.height
  const free = !!draft || !!data?.look.free
  const drawing = useMemo(
    () => (data ? drawChallengePanel({ ...data, blocks: draft ?? data.blocks, look: { ...data.look, free } }, width, height, { picture, clip: 'studio' }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fonts : une police vient d'arriver, les largeurs changent
    [data, draft, free, width, height, picture, fonts],
  )
  if (!data || !drawing) return null

  const step = (): Step => ({ blocks: data.blocks, counters: data.counters, look: data.look })
  const set = async (patch: ChallengePatch) => {
    const before = step()
    const ok = await act.run(() => setChallenge(patch).then(() => undefined))
    if (ok) setPast((p) => [...p.slice(-19), before])
    return ok
  }
  const undo = () => {
    const last = past.at(-1)
    if (!last) return
    // Un compteur créé depuis reste, avec sa valeur : on ne perd jamais un compte.
    void act.run(() => setChallenge({ ...last, counters: withCounters(last.counters, data.counters) }).then(() => undefined)).then((ok) => { if (ok) setPast((p) => p.slice(0, -1)) })
  }
  const change = (id: string, part: Partial<ChallengeBlock>) => set({ blocks: data.blocks.map((b) => (b.id === id ? { ...b, ...part } : b)) })
  const add = async (b: ChallengeBlock, counters: ChallengeCounter[] = []) => {
    const placed = data.look.free ? { ...b, at: b.kind === 'image' ? freeSpot(data.blocks, 0.2, 0.3) : freeSpot(data.blocks) } : b
    if (await set({ blocks: [...data.blocks, placed], ...(counters.length > 0 && { counters: withCounters(data.counters, counters) }) })) setChosen(b.id)
  }
  const current = data.blocks.find((b) => b.id === chosen)

  function grab(e: PointerEvent<HTMLElement>, b: ChallengeBlock, corner: boolean) {
    if (e.button !== 0 || !data || !drawing) return
    e.preventDefault()
    e.stopPropagation()
    setChosen(b.id)
    const frame = (e.currentTarget.closest('.panel-frame') as HTMLElement).getBoundingClientRect()
    const from = { x: e.clientX, y: e.clientY }
    const base = data.look.free ? data.blocks : freeze(data.blocks, drawing.boxes)
    const start = base.find((x) => x.id === b.id)?.at ?? drawing.boxes[b.id]
    let next: ChallengeBlock[] | null = null
    const move = (ev: globalThis.PointerEvent) => {
      if (!next && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return // simple clic
      const dx = (ev.clientX - from.x) / frame.width, dy = (ev.clientY - from.y) / frame.height
      const at = corner ? stretchBox(start, dx, dy) : slide(start, dx, dy)
      next = base.map((x) => (x.id === b.id ? { ...x, at } : x))
      setDraft(next)
    }
    const stop = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (next && ev.type === 'pointerup') void set({ blocks: next, look: { ...data.look, free: true } }).finally(() => setDraft(null))
      else setDraft(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  /** Les flèches du clavier déplacent le bloc choisi. */
  const nudge = (key: string, b: ChallengeBlock) => {
    const by: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }
    if (!by[key]) return false
    const base = data.look.free ? data.blocks : freeze(data.blocks, drawing.boxes)
    void set({ blocks: base.map((x) => (x.id === b.id && x.at ? { ...x, at: inside({ ...x.at, x: x.at.x + by[key][0], y: x.at.y + by[key][1] }) } : x)), look: { ...data.look, free: true } })
    return true
  }

  const importPicture = (file: File) => act.run(async () => {
    const got = await wholePicture(file, 1920, 5_500_000)
    await setChallengePicture(got.image, got.ratio)
    // Les blocs se posent à la main sur une image : elle a ses propres cases.
    await setChallenge({ blocks: data.look.free ? data.blocks : freeze(data.blocks, drawing.boxes), look: { ...data.look, free: true } })
    await onPlace({ rect: fitPicture(rect, got.ratio, canvas.ratio) })
  })

  const f = drawing.frame, percent = (v: number, of: number) => `${(100 * v) / of}%`
  const shown = (draft ?? data.blocks).filter((b) => !b.hidden)
  return (
    <section className="panel-studio" data-anchor="challenge-panel" aria-label="Composer ton défi">
      <div className="compose-head">
        <h3>Compose ton défi</h3>
        <div className="row-buttons">
          {past.length > 0 && <button type="button" className="button button-sm" disabled={act.busy} onClick={undo}>Annuler</button>}
          {data.look.free && <button type="button" className="button button-sm" disabled={act.busy} title="Hune remet les blocs en lignes, à la plus grande taille possible" onClick={() => set({ look: { ...data.look, free: false } })}>Ranger tout seul</button>}
        </div>
      </div>
      <details className="howto" open={data.blocks.length < 2}>
        <summary>Partir d’un modèle</summary>
        <div className="panel-templates">
          {templates.map((t) => <button key={t.id} type="button" disabled={act.busy} onClick={() => { setChosen(''); void set(applyTemplate(data, t)) }}><b>{t.label}</b><span className="muted small">{t.hint}</span></button>)}
        </div>
      </details>

      <div className="panel-stage" style={{ aspectRatio: width / height, width: `min(100%, ${(62 * width) / height}vh)` }} onPointerDown={() => setChosen('')}>
        <div ref={hideBroken} className="panel-svg" aria-hidden dangerouslySetInnerHTML={{ __html: drawing.svg }} />
        <div className="panel-frame" style={{ left: percent(f.x, width), top: percent(f.y, height), width: percent(f.w, width), height: percent(f.h, height) }}>
          {shown.map((b) => {
            const at: ObsRect | undefined = drawing.boxes[b.id]
            if (!at) return null
            const on = chosen === b.id
            return (
              <div key={b.id} role="button" tabIndex={0} aria-label={blockName(b, data)} aria-pressed={on} className={`stage-box${on ? ' is-on' : ''}`} style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${at.w * 100}%`, height: `${at.h * 100}%` }}
                onPointerDown={(e) => grab(e, b, false)} onKeyDown={(e) => { if (nudge(e.key, b) || e.key === 'Enter') { e.preventDefault(); setChosen(b.id) } }}>
                {on && <span className="stage-handle h-se" onPointerDown={(e) => grab(e, b, true)} />}
              </div>
            )
          })}
        </div>
      </div>
      <p className="muted small stage-tip">Clique sur un bloc pour le régler. Glisse-le pour le placer, tire son coin pour l’agrandir.</p>
      {drawing.smallest > 0 && drawing.smallest < 13 && <p className="accent-text-warn small">Le plus petit texte sera difficile à lire pour tes viewers : agrandis le défi dans la scène, ou enlève un bloc.</p>}
      {act.msg && !act.msg.ok && <p className="accent-text-warn small" role="alert">{act.msg.text}</p>}

      {current && <BlockForm key={current.id} b={current} c={data} busy={act.busy} change={(part) => change(current.id, part)} set={set} onMove={(by) => {
        const list = data.blocks.filter((b) => b.id !== current.id)
        list.splice(Math.max(0, data.blocks.indexOf(current) + by), 0, current)
        void set({ blocks: list })
      }} onRemove={() => { setChosen(''); void set({ blocks: data.blocks.filter((b) => b.id !== current.id) }) }} />}

      <Add c={data} busy={act.busy || data.blocks.length >= 30} add={add} addPicture={(file) => void act.run(async () => {
        const got = await wholePicture(file, 512, 280_000)
        const b = block('image', got)
        await setChallenge({ blocks: [...data.blocks, data.look.free ? { ...b, at: freeSpot(data.blocks, 0.2, 0.3) } : b] })
        setChosen(b.id)
      })} />
      {data.blocks.some((b) => b.hidden) && <p className="muted small">Cachés : {data.blocks.filter((b) => b.hidden).map((b) => <button key={b.id} type="button" className="linkbtn" disabled={act.busy} onClick={() => { setChosen(b.id); void change(b.id, { hidden: false }) }}>{blockName(b, data)}</button>)}</p>}

      <div className="panel-own">
        <div>
          <b>{data.picture.id ? 'Ton image est derrière les blocs' : 'Tu as déjà ton panneau ?'}</b>
          <p className="muted small">{data.picture.id ? 'Glisse chaque bloc dans sa case.' : 'Importe ton image (PNG, JPEG ou GIF), puis pose tes compteurs dessus. Un PNG transparent le reste.'}</p>
        </div>
        <div className="row-buttons">
          <label className="button button-sm file-button">{data.picture.id ? 'Changer d’image' : 'Importer mon image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={act.busy} onChange={(e) => { const file = pickFile(e); if (file) void importPicture(file) }} /></label>
          {data.picture.id && <button type="button" className="button button-sm" disabled={act.busy} onClick={() => act.run(() => setChallengePicture('', 0).then(() => undefined))}>L’enlever</button>}
        </div>
      </div>
      <details className="howto">
        <summary>Lettres et couleurs</summary>
        <div className="howto-body challenge-fields"><Look c={data} busy={act.busy} set={set} /></div>
      </details>
    </section>
  )
}

const blockName = (b: ChallengeBlock, c: Challenge) => (b.kind === 'counter' && c.counters.find((x) => x.id === b.counter)?.name) || ((b.kind === 'title' || b.kind === 'text') && b.text) || kindNames[b.kind]

function Add({ c, busy, add, addPicture }: { c: Challenge; busy: boolean; add: (b: ChallengeBlock, counters?: ChallengeCounter[]) => Promise<void>; addPicture: (f: File) => void }) {
  const [name, setName] = useState('')
  const ready = readyCounters()
  const list = [...c.counters, ...ready.filter((r) => !c.counters.some((x) => x.id === r.id))].filter((x) => !c.blocks.some((b) => b.kind === 'counter' && b.counter === x.id))
  const make = (kind: ChallengeBlockKind) => {
    if (kind === 'versus' || kind === 'ratio') return add(block(kind, { counter: 'win', versus: 'loss' }), ready.filter((x) => x.id === 'win' || x.id === 'loss'))
    return add(block(kind, kind === 'text' ? { text: 'Ton texte' } : {}))
  }
  return (
    <div className="panel-add">
      <h3>Ajouter</h3>
      <div>
        <p className="stat-label">Compteurs</p>
        <div className="chip-row">
          {list.map((x) => <button key={x.id} type="button" className="button button-sm" disabled={busy} onClick={() => void add(block('counter', { counter: x.id }), [x])}>{x.name}</button>)}
          <form className="panel-own-counter" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; const x = namedCounter(n); setName(''); void add(block('counter', { counter: x.id }), [x]) }}>
            <input className="input" value={name} maxLength={24} placeholder="Le tien : sauts ratés" aria-label="Nom de ton compteur" onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="button button-sm" disabled={busy || !name.trim() || c.counters.length >= 12}>Créer</button>
          </form>
        </div>
      </div>
      {addable.map((g) => (
        <div key={g.title}>
          <p className="stat-label">{g.title}</p>
          <div className="chip-row">
            {g.kinds.map((k) => <button key={k} type="button" className="button button-sm" disabled={busy || (needsGames.has(k) && c.games.length === 0)} title={needsGames.has(k) && c.games.length === 0 ? 'Ajoute d’abord un jeu' : undefined} onClick={() => void make(k)}>{kindNames[k]}</button>)}
            {g.title === addable[0].title && <label className="button button-sm file-button">{kindNames.image}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => { const file = pickFile(e); if (file) addPicture(file) }} /></label>}
          </div>
        </div>
      ))}
    </div>
  )
}

const named = new Set<ChallengeBlockKind>(['counter', 'versus', 'ratio', 'attempt', 'boss', 'total', 'done', 'last', 'bar'])
const drawn = new Set<ChallengeBlockKind>(['image', 'cover', 'games', 'bar'])

function BlockForm({ b, c, busy, change, set, onMove, onRemove }: { b: ChallengeBlock; c: Challenge; busy: boolean; change: (p: Partial<ChallengeBlock>) => Promise<boolean>; set: (p: ChallengePatch) => Promise<boolean>; onMove: (by: number) => void; onRemove: () => void }) {
  const counter = c.counters.find((x) => x.id === b.counter)
  const edit = (part: Partial<ChallengeCounter>) => set({ counters: c.counters.map((x) => (x.id === b.counter ? { ...x, ...part } : x)) })
  const at = c.blocks.indexOf(b)
  const which = (value: string, key: 'counter' | 'versus', label: string, none?: string) => (
    <label className="stat-label challenge-field">{label}
      <select className="input" value={value} disabled={busy} onChange={(e) => void change({ [key]: e.target.value })}>
        {none && <option value="">{none}</option>}
        {c.counters.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
  )
  return (
    <div className="panel-block" role="group" aria-label={`Régler ${blockName(b, c)}`}>
      <div className="compose-head">
        <b>{kindNames[b.kind]}</b>
        <div className="row-buttons">
          {!c.look.free && <><button type="button" className="button button-sm" disabled={busy || at === 0} onClick={() => onMove(-1)}>Avant</button><button type="button" className="button button-sm" disabled={busy || at === c.blocks.length - 1} onClick={() => onMove(1)}>Après</button></>}
          <button type="button" className="button button-sm" disabled={busy} onClick={() => void change({ hidden: !b.hidden })}>{b.hidden ? 'Montrer' : 'Cacher'}</button>
          <button type="button" className="button button-sm" disabled={busy} onClick={onRemove}>Enlever</button>
        </div>
      </div>
      <div className="panel-fields">
        {(b.kind === 'title' || b.kind === 'text') && <Field label="Texte" value={b.text} max={120} placeholder="Mon défi" onSave={(text) => change({ text })} />}
        {b.kind === 'counter' && counter && <>
          <Field label="Nom" value={counter.name} max={24} onSave={(name) => (name ? edit({ name }) : Promise.resolve(true))} />
          <label className="stat-label challenge-field">Valeur<NumberField value={counter.value} zero label="Valeur" onSave={async (v) => { await pressChallenge(counter.id, { by: v - counter.value }); return true }} /></label>
        </>}
        {b.kind === 'bar' && which(b.counter, 'counter', 'Suit', 'Les boss de tes jeux')}
        {(b.kind === 'versus' || b.kind === 'ratio') && <>{which(b.counter, 'counter', 'Gagné')}{which(b.versus, 'versus', 'Perdu')}</>}
        {counter && (b.kind === 'counter' || b.kind === 'bar') && <label className="stat-label challenge-field">Objectif<NumberField value={counter.goal} label="Objectif" onSave={(goal) => edit({ goal })} /></label>}
        {named.has(b.kind) && b.kind !== 'counter' && b.text !== '-' && <Field label="Nom affiché" value={b.text} max={60} placeholder="Automatique" onSave={(text) => change({ text })} />}
        {(b.kind === 'game' || b.kind === 'clock' || b.kind === 'hour') && <Field label="Petit texte dessous" value={b.text} max={60} onSave={(text) => change({ text })} />}
        {!c.look.free && b.kind !== 'games' && <Slider label="Taille" value={b.size} min={50} max={250} step={10} show={(v) => `${v} %`} onSet={(size) => void change({ size })} />}
      </div>
      {b.kind === 'bar' && !(counter?.goal ?? c.games.every((g) => g.total > 0) ) && <p className="accent-text-warn small">Donne un objectif pour que la barre apparaisse.</p>}
      {named.has(b.kind) && <label className="check small"><input type="checkbox" checked={b.text !== '-'} disabled={busy} onChange={(e) => void change({ text: e.target.checked ? '' : '-' })} /> Montrer son nom</label>}
      {b.kind === 'counter' && counter && <label className="check small"><input type="checkbox" checked={counter.keep} disabled={busy} onChange={(e) => void edit({ keep: e.target.checked })} /> Le garder quand je commence une nouvelle tentative</label>}
      {b.kind !== 'image' && b.kind !== 'cover' && <Colors label="Couleur" value={b.color} list={[['', 'Automatique'], ['accent', 'Principale'], ['#ffffff', 'Blanc'], ['#141413', 'Noir']]} busy={busy} onPick={(color) => void change({ color })} />}
      {b.kind !== 'games' && b.kind !== 'cover' && <label className="check small"><input type="checkbox" checked={b.plate} disabled={busy} onChange={(e) => void change({ plate: e.target.checked })} /> Un fond derrière, pour mieux le lire</label>}
      {c.look.free && !drawn.has(b.kind) && (
        <div className="chip-row">
          <span className="stat-label">Dans son cadre</span>
          {([['left', 'À gauche'], ['', 'Au centre'], ['right', 'À droite']] as [ChallengeBlock['align'], string][]).map(([v, label]) => <button key={v || 'center'} type="button" className={`button button-sm${b.align === v ? ' is-on' : ''}`} aria-pressed={b.align === v} disabled={busy} onClick={() => void change({ align: v })}>{label}</button>)}
        </div>
      )}
    </div>
  )
}

const letters: [ChallengeFont, string][] = [['serif', 'Classique'], ['sans', 'Moderne'], ['montserrat', 'Montserrat'], ['poppins', 'Poppins'], ['bebas', 'Bebas'], ['anton', 'Anton'], ['bangers', 'Bangers'], ['marker', 'Feutre'], ['pacifico', 'Pacifico'], ['mono', 'Machine']]

function Look({ c, busy, set }: { c: Challenge; busy: boolean; set: (p: ChallengePatch) => Promise<boolean> }) {
  const look = (part: Partial<Challenge['look']>) => void set({ look: { ...c.look, ...part } })
  return (
    <>
      <div>
        <p className="stat-label">Lettres</p>
        <div className="chip-row">{letters.map(([id, label]) => <button key={id} type="button" className={`button button-sm${c.look.font === id ? ' is-on' : ''}`} style={{ fontFamily: fontFace(id) }} aria-pressed={c.look.font === id} disabled={busy} onClick={() => look({ font: id })}>{label}</button>)}</div>
      </div>
      <Colors label="Couleur principale" value={c.look.accent} list={[['#d9b45b', 'Or'], ['#ffffff', 'Blanc']]} busy={busy} onPick={(accent) => look({ accent })} />
      {!c.picture.id && <Colors label="Fond" value={c.look.background} list={[['', 'Aucun'], ['#0b0b0a', 'Noir'], ['#ffffff', 'Blanc']]} busy={busy} onPick={(background) => look({ background })} />}
      {!c.picture.id && c.look.background && <Slider label="Opacité du fond" value={c.look.opacity} min={0} max={100} step={5} show={(v) => `${v} %`} onSet={(opacity) => look({ opacity })} />}
      <Slider label="Contour" value={c.look.border} min={0} max={30} step={2} show={(v) => (v === 0 ? 'Aucun' : `${v}`)} onSet={(border) => look({ border })} />
      <Slider label="Coins arrondis" value={c.look.radius} min={0} max={100} step={5} show={(v) => `${v} %`} onSet={(radius) => look({ radius })} />
    </>
  )
}
