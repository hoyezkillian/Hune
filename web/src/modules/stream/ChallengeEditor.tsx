// Le défi montré aux viewers, à côté de la scène : compter en un clic et tenir la liste de ses jeux.
// Le panneau lui-même se compose dans ChallengeStudio.tsx, sous l'aperçu de la scène.
import { useState } from 'react'
import { useAction } from '../../components/useAction'
import { pressChallenge, setChallenge, useChallenge, useGaming } from '../../core/api'
import type { Challenge, ChallengeGame, ChallengePatch, Game } from '../../core/types'
import { gameCover, pickFile } from './pictures'
import { IconCross } from './sceneIcons'

type Do = (action: () => Promise<unknown>) => Promise<boolean>

export function ChallengeEditor() {
  const { data, reload } = useChallenge()
  const act = useAction(reload)
  if (!data) return null
  const set = (patch: ChallengePatch) => act.run(async () => { await setChallenge(patch) })
  return (
    <div className="challenge">
      <Counters c={data} busy={act.busy} run={act.run} set={set} />
      <Games c={data} busy={act.busy} set={set} run={act.run} />
      {act.msg && !act.msg.ok && <p className="accent-text-warn small" role="alert">{act.msg.text}</p>}
      <p className="muted small">Pour compter sans quitter ton jeu, choisis des touches dans Studio, onglet « Raccourcis ».</p>
    </div>
  )
}

function Counters({ c, busy, run, set }: { c: Challenge; busy: boolean; run: Do; set: (p: ChallengePatch) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [again, setAgain] = useState(false)
  const now = c.games.find((g) => g.id === c.current)
  const full = !!now && now.total > 0 && now.done >= now.total
  const unit = c.unit || 'boss'
  const beat = async () => { if (await run(() => pressChallenge('boss', { name: name.trim() }))) setName('') }
  const shows = (kind: string) => c.blocks.some((b) => b.kind === kind)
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
      {c.counters.length > 0 && (
        <ul className="challenge-counters">
          {c.counters.map((x) => (
            <li key={x.id}>
              <span className="challenge-count"><b>{x.value}</b> <span>{x.name}</span>{x.goal > 0 && <span className="muted small">sur {x.goal}</span>}</span>
              <button type="button" className="button button-sm" disabled={busy} aria-label={`Ajouter un à ${x.name}`} onClick={() => run(() => pressChallenge(x.id))}>+1</button>
              <button type="button" className="button button-sm" disabled={busy || x.value === 0} aria-label={`Enlever un à ${x.name}`} onClick={() => run(() => pressChallenge(x.id, { by: -1 }))}>−1</button>
              <button type="button" className="icon-button" disabled={busy} title="Supprimer ce compteur" aria-label={`Supprimer ${x.name}`} onClick={() => set({ counters: c.counters.filter((y) => y.id !== x.id), blocks: c.blocks.filter((b) => b.counter !== x.id && b.versus !== x.id) })}><IconCross /></button>
            </li>
          ))}
        </ul>
      )}
      {shows('clock') && (
        <div className="chip-row">
          <span className="stat-label">Chrono</span>
          <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => pressChallenge('clock'))}>{c.running ? 'Pause' : 'Lancer'}</button>
          <button type="button" className="button button-sm" disabled={busy || (!c.running && c.elapsedMs === 0)} onClick={() => run(() => pressChallenge('clock-reset'))}>Remettre à zéro</button>
        </div>
      )}
      {again
        ? (
          <div className="notice small">
            <p>Les compteurs repartent à zéro, sauf ceux que tu as choisi de garder. Tes jeux et tes textes restent.</p>
            <div className="chip-row">
              <button type="button" className="button button-primary button-sm" disabled={busy} onClick={async () => { if (await run(() => pressChallenge('attempt'))) setAgain(false) }}>Commencer la tentative {c.attempt + 1}</button>
              <button type="button" className="button button-sm" onClick={() => setAgain(false)}>Annuler</button>
            </div>
          </div>
        )
        : (shows('attempt') || c.games.length > 0) && (
          <div className="chip-row">
            <span className="stat-label">Tentative {c.attempt}</span>
            <button type="button" className="button button-sm" onClick={() => setAgain(true)}>Nouvelle tentative</button>
            <button type="button" className="linkbtn small" disabled={busy || c.attempt < 2} title="Corrige seulement le numéro" onClick={() => run(() => pressChallenge('attempt-fix', { by: -1 }))}>Une de moins</button>
          </div>
        )}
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
      {c.games.length === 0 && <p className="muted small">Facultatif : ajoute un jeu pour montrer son nom et compter ses boss.</p>}
      <ul className="challenge-games">
        {c.games.map((g) => (
          <li key={g.id} className={g.id === c.current ? 'is-on' : ''}>
            <button type="button" className="challenge-name" aria-pressed={g.id === c.current} disabled={busy} title="Le jeu en cours" onClick={() => set({ current: g.id })}><b>{g.name}</b>{g.id === c.current && <span className="muted small">en cours</span>}</button>
            <label className="muted small">sur <NumberField value={g.total} label={`Total de ${g.name}`} onSave={(total) => change(g.id, { total })} /></label>
            <label className="linkbtn small" title="Choisir une image pour ce jeu">Image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { const file = pickFile(e); if (file) void run(async () => { const image = await gameCover(file); await setChallenge({ games: c.games.map((x) => (x.id === g.id ? { ...x, image } : x)) }) }) }} /></label>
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
      {c.games.length > 0 && <Field label="Ce que tu bats" value={c.unit} max={20} placeholder="boss" onSave={(unit) => set({ unit })} />}
    </div>
  )
}

/** Un texte enregistré quand on quitte le champ, ou par Entrée */
export function Field({ label, value, max, placeholder, onSave }: { label: string; value: string; max: number; placeholder?: string; onSave: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = async () => { if (draft === null) return; if (draft.trim() === value || (await onSave(draft.trim()))) setDraft(null) }
  return <label className="stat-label challenge-field">{label}<input className="input" value={draft ?? value} maxLength={max} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} onBlur={() => void done()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}

export function NumberField({ value, label, zero, onSave }: { value: number; label: string; zero?: boolean; onSave: (v: number) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const done = async () => { if (draft === null) return; const n = Math.min(9999, Number(draft.replace(/\D/g, '')) || 0); if (n === value || (await onSave(n))) setDraft(null) }
  return <input className="input" inputMode="numeric" size={4} aria-label={label} placeholder="?" value={draft ?? (value || (zero ? 0 : ''))} onChange={(e) => setDraft(e.target.value)} onBlur={() => void done()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const steamId = (library: Game[], name: string) => library.find((g) => plain(g.name) === plain(name))?.appId ?? 0
