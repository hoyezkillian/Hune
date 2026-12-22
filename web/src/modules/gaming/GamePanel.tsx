import { useEffect, useState, type FormEvent } from 'react'
import { Help } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { addGoal, deleteGamingItem, getAchievements, isLive, saveNote, setGoalDone } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { Achievement, Game, GameNote, Goal } from '../../core/types'
import { hoursOf } from './format'

/** Barre de progression neutre (une progression n'est pas une alerte : pas de rouge) */
function Progress({ percent, label }: { percent: number; label: string }) {
  return (
    <div className="meter" role="progressbar" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="meter-fill fill-ok" style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  )
}

/** Fiche d'un jeu : temps de jeu, succès, objectifs et notes (que l'IA reçoit pour ses tutos) */
export function GamePanel({ game, goals, notes, steamKey, onChange }: { game: Game; goals: Goal[]; notes: GameNote[]; steamKey: boolean; onChange: () => void }) {
  const [ach, setAch] = useState<Achievement[] | null>(null)
  const [achErr, setAchErr] = useState<string | null>(null)
  const [goal, setGoal] = useState({ title: '', targetHours: 0 })
  const [editing, setEditing] = useState<{ id?: string; title: string; content: string } | null>(null)
  const { busy, msg, run } = useAction(onChange)

  useEffect(() => {
    // le composant est recréé à chaque changement de jeu (key) : pas d'état à remettre à zéro
    if (!steamKey) return
    let cancelled = false
    getAchievements(game.appId).then((a) => !cancelled && setAch(a)).catch((e) => !cancelled && setAchErr((e as Error).message))
    return () => { cancelled = true }
  }, [game.appId, steamKey])

  const done = ach?.filter((a) => a.achieved).length ?? 0
  const recent = ach?.filter((a) => a.achieved && a.unlockedAt).sort((a, b) => b.unlockedAt!.localeCompare(a.unlockedAt!)).slice(0, 4) ?? []

  const submitGoal = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      await addGoal({ appId: game.appId, title: goal.title, targetHours: goal.targetHours })
      setGoal({ title: '', targetHours: 0 })
    })
  }
  const submitNote = (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    run(async () => {
      await saveNote({ ...editing, kind: 'note', appId: game.appId })
      setEditing(null)
    }, 'Enregistré.')
  }

  return (
    <Card anchor="game" title={game.name} action={<a href={`https://store.steampowered.com/app/${game.appId}`} target="_blank" rel="noopener noreferrer">Steam ↗</a>}>
      <div className="game-head">
        {game.headerUrl && <img className="game-banner" src={game.headerUrl} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        <div className="kv-row">
          <span>temps de jeu <b>{hoursOf(game.playtimeMinutes)}</b></span>
          <span>2 semaines <b>{hoursOf(game.playtime2WeeksMinutes)}</b></span>
          <span>dernière partie <b>{game.lastPlayed ? timeAgo(game.lastPlayed) : '—'}</b></span>
          <span>{game.installed ? 'installé' : 'non installé'}</span>
        </div>
      </div>

      <h3 className="sub">Succès</h3>
      {!steamKey ? <p className="muted small">Pour voir tes succès, relie Steam dans « Réglages ».</p>
        : achErr ? <p className="muted small">{achErr}</p>
        : !ach ? <p className="muted small">Lecture des succès…</p>
        : ach.length === 0 ? <p className="muted small">Ce jeu n’a pas de succès Steam.</p>
        : (
          <>
            <p className="small"><b>{done} / {ach.length}</b> <span className="muted">({Math.round((done / ach.length) * 100)} %)</span></p>
            <Progress percent={(done / ach.length) * 100} label="Succès débloqués" />
            {recent.length > 0 && <p className="muted small">Derniers : {recent.map((a) => a.name).join(' · ')}</p>}
          </>
        )}

      <h3 className="sub">Objectifs</h3>
      <ul className="items compact-items">
        {goals.map((g) => (
          <li key={g.id} className={g.done ? 'accent-ok is-dim' : ''}>
            <div className="item-top">
              <label className="check"><input type="checkbox" checked={g.done} disabled={!isLive || busy} onChange={() => run(() => setGoalDone(g.id, !g.done))} /> {g.title}</label>
              {isLive && <button type="button" className="linklike small" disabled={busy} onClick={() => run(() => deleteGamingItem('goals', g.id))}>retirer</button>}
            </div>
            {g.targetHours > 0 && <Progress percent={(game.playtimeMinutes / 60 / g.targetHours) * 100} label={g.title} />}
          </li>
        ))}
        {goals.length === 0 && <li className="muted small">Aucun objectif pour ce jeu.</li>}
      </ul>
      {isLive && (
        <form className="idea-form plain" onSubmit={submitGoal}>
          <input className="input" value={goal.title} onChange={(e) => setGoal({ ...goal, title: e.target.value })} placeholder="Nouvel objectif (ex. battre Malenia)" maxLength={140} aria-label="Objectif" />
          <input className="input" type="number" min={0} value={goal.targetHours || ''} onChange={(e) => setGoal({ ...goal, targetHours: Number(e.target.value) })} placeholder="heures visées (option)" aria-label="Heures visées" />
          <button type="submit" className="button button-sm" disabled={busy || !goal.title.trim()}>Ajouter</button>
        </form>
      )}

      <h3 className="sub">Notes <Help term="notes" /> {isLive && !editing && <button type="button" className="linklike small" onClick={() => setEditing({ title: '', content: '' })}>+ ajouter</button>}</h3>
      {editing && (
        <form className="stack-form" onSubmit={submitNote}>
          <input className="input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="Titre (ex. Mon build saignement)" maxLength={140} required aria-label="Titre" />
          <textarea className="input textarea" value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} placeholder="Arme, stats, talismans, boss bloquant, ce que tu as déjà essayé…" rows={8} aria-label="Contenu" />
          <div className="row-buttons">
            <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
            <button type="button" className="button button-sm" onClick={() => setEditing(null)}>Annuler</button>
          </div>
        </form>
      )}
      {notes.length === 0 && !editing && <p className="muted small">Ton équipement, ta stratégie, où tu en es…</p>}
      {notes.map((n) => (
        <details key={n.id} className="note">
          <summary><b>{n.title}</b> <span className="muted small">· {timeAgo(n.updatedAt)}</span></summary>
          <pre className="note-body">{n.content}</pre>
          {isLive && (
            <div className="row-buttons">
              <button type="button" className="button button-sm" onClick={() => setEditing({ id: n.id, title: n.title, content: n.content })}>Modifier</button>
              <button type="button" className="button button-sm" disabled={busy} onClick={() => run(() => deleteGamingItem('notes', n.id))}>Supprimer</button>
            </div>
          )}
        </details>
      ))}
      {msg && !msg.ok && <p className="small accent-text-warn" role="status">{msg.text}</p>}
    </Card>
  )
}
