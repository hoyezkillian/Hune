// Le défi montré aux viewers : compter en un clic, puis régler ses jeux, ses textes et ses couleurs.
import { useState, type ChangeEvent } from 'react'
import { useAction } from '../../components/useAction'
import { pressChallenge, setChallenge, useChallenge, useGaming } from '../../core/api'
import type { Challenge, ChallengeGame, ChallengeLook, ChallengePart, ChallengePatch, Game } from '../../core/types'
import { Colors, Slider } from './LookControls'
import { IconCross } from './sceneIcons'

type Do = (action: () => Promise<unknown>) => Promise<boolean>

export function ChallengeEditor() {
  const { data, reload } = useChallenge()
  const act = useAction(reload)
  if (!data) return null
  const set = (patch: ChallengePatch) => act.run(async () => { await setChallenge(patch) })
  return (
    <div className="challenge">
      <Counters c={data} busy={act.busy} run={act.run} />
      <Games c={data} busy={act.busy} set={set} run={act.run} />
      <details className="howto">
        <summary>Textes</summary>
        <div className="howto-body challenge-fields">
          <Field label="Titre" value={data.title} max={60} placeholder="Mon défi" onSave={(title) => set({ title })} />
          <Field label="Sous-titre" value={data.subtitle} max={80} placeholder="Tous les boss, tous les DLC" onSave={(subtitle) => set({ subtitle })} />
          <Field label="Règle" value={data.rule} max={40} placeholder="Sans mourir" onSave={(rule) => set({ rule })} />
          <Field label="Ce que tu comptes" value={data.unit} max={20} placeholder="boss" onSave={(unit) => set({ unit })} />
        </div>
      </details>
      <details className="howto">
        <summary>Apparence</summary>
        <div className="howto-body challenge-fields"><Look c={data} busy={act.busy} set={set} /></div>
      </details>
      {act.msg && !act.msg.ok && <p className="accent-text-warn small" role="alert">{act.msg.text}</p>}
      <p className="muted small">Pour compter sans quitter ton jeu, choisis des touches dans Studio, onglet « Raccourcis ».</p>
    </div>
  )
}

function Counters({ c, busy, run }: { c: Challenge; busy: boolean; run: Do }) {
  const [name, setName] = useState('')
  const [again, setAgain] = useState(false)
  const now = c.games.find((g) => g.id === c.current)
  const full = !!now && now.total > 0 && now.done >= now.total
  const unit = c.unit || 'boss'
  const beat = async () => { if (await run(() => pressChallenge('boss', { name: name.trim() }))) setName('') }
  return (
    <>
      {now && (
        <form className="challenge-beat" onSubmit={(e) => { e.preventDefault(); void beat() }}>
          <p className="stat-label">{now.name} : {now.done}{now.total > 0 && ` / ${now.total}`}</p>
          <input className="input" value={name} maxLength={60} placeholder="Son nom, si tu veux" aria-label="Nom à afficher" onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="button button-primary button-sm" disabled={busy || full}>+1 {unit}</button>
          <button type="button" className="button button-sm" disabled={busy || now.done === 0} aria-label="Enlever un" onClick={() => run(() => pressChallenge('boss', { by: -1 }))}>−1</button>
        </form>
      )}
      <div className="chip-row">
        <span className="stat-label">Morts : {c.deaths}</span>
        <button type="button" className="button button-sm" disabled={busy} aria-label="Ajouter une mort" onClick={() => run(() => pressChallenge('death'))}>+1</button>
        <button type="button" className="button button-sm" disabled={busy || c.deaths === 0} aria-label="Enlever une mort" onClick={() => run(() => pressChallenge('death', { by: -1 }))}>−1</button>
      </div>
      {!c.hide.includes('clock') && (
        <div className="chip-row">
          <span className="stat-label">Chrono</span>
          <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => pressChallenge('clock'))}>{c.running ? 'Pause' : 'Lancer'}</button>
          <button type="button" className="button button-sm" disabled={busy || (!c.running && c.elapsedMs === 0)} onClick={() => run(() => pressChallenge('clock-reset'))}>Remettre à zéro</button>
        </div>
      )}
      {again
        ? (
          <div className="notice small">
            <p>Tous les compteurs repartent à zéro. Tes jeux et tes textes restent.</p>
            <div className="chip-row">
              <button type="button" className="button button-primary button-sm" disabled={busy} onClick={async () => { if (await run(() => pressChallenge('attempt'))) setAgain(false) }}>Commencer la tentative {c.attempt + 1}</button>
              <button type="button" className="button button-sm" onClick={() => setAgain(false)}>Annuler</button>
            </div>
          </div>
        )
        : c.games.length > 0 && <div className="chip-row"><span className="stat-label">Tentative {c.attempt}</span><button type="button" className="button button-sm" onClick={() => setAgain(true)}>Nouvelle tentative</button></div>}
    </>
  )
}

function Games({ c, busy, set, run }: { c: Challenge; busy: boolean; set: (p: ChallengePatch) => Promise<boolean>; run: Do }) {
  const { data } = useGaming()
  const [name, setName] = useState('')
  const library = data?.library ?? []
  const change = (id: string, part: Partial<ChallengeGame>) => set({ games: c.games.map((g) => (g.id === id ? { ...g, ...part } : g)) })
  const add = async () => {
    const wanted = name.trim()
    if (!wanted) return
    if (await set({ games: [...c.games, { id: crypto.randomUUID(), name: wanted, appId: steamId(library, wanted), image: '', done: 0, total: 0 }] })) setName('')
  }
  return (
    <div>
      <p className="stat-label">Tes jeux</p>
      {c.games.length === 0 && <p className="muted small">Ajoute le jeu de ton défi : tu pourras compter tout de suite.</p>}
      <ul className="challenge-games">
        {c.games.map((g) => (
          <li key={g.id} className={g.id === c.current ? 'is-on' : ''}>
            <button type="button" className="challenge-name" aria-pressed={g.id === c.current} disabled={busy} title="Le jeu en cours" onClick={() => set({ current: g.id })}><b>{g.name}</b>{g.id === c.current && <span className="muted small">en cours</span>}</button>
            <label className="muted small">sur <NumberField value={g.total} label={`Total de ${g.name}`} onSave={(total) => change(g.id, { total })} /></label>
            <label className="linkbtn small" title="Choisir une image pour ce jeu">Image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { const file = pick(e); if (file) void run(async () => { const image = await cover(file); await setChallenge({ games: c.games.map((x) => (x.id === g.id ? { ...x, image } : x)) }) }) }} /></label>
            <button type="button" className="icon-button" disabled={busy} title="Retirer ce jeu" aria-label={`Retirer ${g.name}`} onClick={() => set({ games: c.games.filter((x) => x.id !== g.id) })}><IconCross /></button>
          </li>
        ))}
      </ul>
      {c.games.length < 12 && (
        <form className="scene-field" onSubmit={(e) => { e.preventDefault(); void add() }}>
          <label className="stat-label">Ajouter un jeu<input className="input" list="challenge-library" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
          <datalist id="challenge-library">{library.filter((g) => !g.notAGame).map((g) => <option key={g.appId} value={g.name} />)}</datalist>
          <button type="submit" className="button button-sm" disabled={busy || !name.trim()}>Ajouter</button>
        </form>
      )}
    </div>
  )
}

const parts: [ChallengePart, string][] = [['games', 'La liste des jeux'], ['last', 'Le dernier battu'], ['attempt', 'La tentative'], ['deaths', 'Les morts'], ['clock', 'Le chrono']]

function Look({ c, busy, set }: { c: Challenge; busy: boolean; set: (p: ChallengePatch) => Promise<boolean> }) {
  const look = (part: Partial<ChallengeLook>) => void set({ look: { ...c.look, ...part } })
  return (
    <>
      <div>
        <p className="stat-label">À montrer</p>
        {parts.map(([id, label]) => <label key={id} className="check small"><input type="checkbox" checked={!c.hide.includes(id)} disabled={busy} onChange={(e) => set({ hide: e.target.checked ? c.hide.filter((h) => h !== id) : [...c.hide, id] })} /> {label}</label>)}
      </div>
      <div>
        <p className="stat-label">Lettres</p>
        <div className="chip-row">
          <button type="button" className={`button button-sm${c.look.serif ? ' is-on' : ''}`} aria-pressed={c.look.serif} disabled={busy} onClick={() => look({ serif: true })}>Classiques</button>
          <button type="button" className={`button button-sm${c.look.serif ? '' : ' is-on'}`} aria-pressed={!c.look.serif} disabled={busy} onClick={() => look({ serif: false })}>Modernes</button>
        </div>
      </div>
      <Colors label="Couleur principale" value={c.look.accent} list={[['#d9b45b', 'Or'], ['#ffffff', 'Blanc']]} busy={busy} onPick={(accent) => look({ accent })} />
      <Colors label="Fond" value={c.look.background} list={[['', 'Aucun'], ['#0b0b0a', 'Noir'], ['#ffffff', 'Blanc']]} busy={busy} onPick={(background) => look({ background })} />
      {c.look.background && <Slider label="Opacité du fond" value={c.look.opacity} min={0} max={100} step={5} show={(v) => `${v} %`} onSet={(opacity) => look({ opacity })} />}
      <Slider label="Contour" value={c.look.border} min={0} max={30} step={2} show={(v) => (v === 0 ? 'Aucun' : `${v}`)} onSet={(border) => look({ border })} />
      <Slider label="Coins arrondis" value={c.look.radius} min={0} max={100} step={5} show={(v) => `${v} %`} onSet={(radius) => look({ radius })} />
    </>
  )
}

/** Un texte enregistré quand on quitte le champ, ou par Entrée */
function Field({ label, value, max, placeholder, onSave }: { label: string; value: string; max: number; placeholder: string; onSave: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = async () => { if (draft === null) return; if (draft.trim() === value || (await onSave(draft.trim()))) setDraft(null) }
  return <label className="stat-label">{label}<input className="input" value={draft ?? value} maxLength={max} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={() => void done()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}

function NumberField({ value, label, onSave }: { value: number; label: string; onSave: (v: number) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = async () => { if (draft === null) return; const n = Math.min(9999, Number(draft.replace(/\D/g, '')) || 0); if (n === value || (await onSave(n))) setDraft(null) }
  return <input className="input" inputMode="numeric" size={4} aria-label={label} placeholder="?" value={draft ?? (value || '')} onChange={(e) => setDraft(e.target.value)} onBlur={() => void done()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const steamId = (library: Game[], name: string) => library.find((g) => plain(g.name) === plain(name))?.appId ?? 0

function pick(e: ChangeEvent<HTMLInputElement>) {
  const file = e.target.files?.[0]
  e.target.value = ''
  return file
}

/** L'image d'un jeu, à la forme des vignettes de Steam, assez légère pour être gardée dans les réglages. */
async function cover(file: File): Promise<string> {
  const image = await createImageBitmap(file).catch(() => { throw new Error('Image illisible.') })
  const c = document.createElement('canvas')
  c.width = 460
  c.height = 215
  const k = Math.max(c.width / image.width, c.height / image.height), w = image.width * k, h = image.height * k
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Image illisible.')
  ctx.drawImage(image, (c.width - w) / 2, (c.height - h) / 2, w, h)
  image.close()
  return c.toDataURL('image/jpeg', 0.85)
}
