// Ce que Hune va faire après une demande dans Ctrl+K : l'accord d'abord s'il en faut un, puis le bilan.
import { useEffect, useRef, useState } from 'react'
import { goTo } from '../../core/goto'
import type { Ask, Job } from './asks'
import { runAsk, type Outcome } from './runAsk'

export type Doable = Exclude<Job, { kind: 'show' }>

export const attempt = (job: Doable): Promise<Outcome> => runAsk(job).catch((e: Error) =>
  ({ ok: false, lines: [e instanceof TypeError ? 'Hune ne répond pas. Est-il toujours ouvert ?' : e.message] }))

/** Ce qui va se passer, ce qu'on peut décocher, et les deux boutons. Rend l'action telle que la personne l'a acceptée. */
export function AskConfirm({ ask, busy, focus = false, onCancel, onAccept }: { ask: Ask; busy: boolean; /** prendre le clavier : jamais dans une page où l'on est en train d'écrire */ focus?: boolean; onCancel: () => void; onAccept: (job: Doable) => void }) {
  const confirm = ask.confirm!
  const job = ask.job as Doable
  const [checked, setChecked] = useState(() => confirm.close.map((c) => c.checked))
  const nothing = job.kind === 'apps' && !job.open.length && !checked.some(Boolean)

  function accept() {
    const close = confirm.close.filter((_, i) => checked[i]).map((c) => c.program)
    onAccept(job.kind === 'apps' || job.kind === 'prepare-live' ? { ...job, close } : job)
  }

  return (
    <>
      {confirm.steps.length > 0 && <ul className="ask-steps">{confirm.steps.map((s) => <li key={s}>{s}</li>)}</ul>}
      {confirm.close.length > 0 && (
        <fieldset disabled={busy}>
          <legend>À fermer</legend>
          {confirm.close.map((c, i) => (
            <label key={c.program.name} className="check">
              <input type="checkbox" checked={checked[i]} onChange={() => setChecked((l) => l.map((x, n) => (n === i ? !x : x)))} />
              {c.program.label}
            </label>
          ))}
        </fieldset>
      )}
      {confirm.warning && <p className="notice accent-warning small">{confirm.warning}</p>}
      <div className="row-buttons">
        <button type="button" className="button button-sm" autoFocus={focus && confirm.danger} disabled={busy} onClick={onCancel}>Annuler</button>
        <button type="button" className="button button-primary button-sm" autoFocus={focus && !confirm.danger} disabled={busy || nothing} onClick={accept}>{busy ? 'En cours…' : confirm.button}</button>
      </div>
    </>
  )
}

export function AskPanel({ ask: asked, back, again, close }: { ask: Ask; back: () => void; again: () => void; close: () => void }) {
  // Figée à l'ouverture : OBS ou la liste des applis peuvent changer pendant qu'on lit.
  const [ask] = useState(asked)
  const { confirm } = ask
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<Outcome | null>(null)
  const started = useRef(false)

  // Rien à fermer ni à supprimer : pas besoin d'accord, on le fait tout de suite.
  useEffect(() => {
    if (confirm || started.current) return // une seule fois, même si React rejoue l'effet
    started.current = true
    attempt(ask.job as Doable).then(setOut)
  }, [confirm, ask])

  function accept(job: Doable) {
    if (started.current) return
    started.current = true
    setBusy(true)
    attempt(job).then(setOut)
  }

  return (
    <div className="ask-panel" onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() }}>
      <h2>{out ? (out.ok ? 'C’est fait' : 'À vérifier') : ask.title}</h2>
      {out ? (
        <>
          <div role="status">{out.lines.map((l) => <p key={l}>{l}</p>)}</div>
          <div className="row-buttons">
            <button type="button" className="button button-sm" onClick={again}>Autre demande</button>
            {out.next
              ? <button type="button" key="next" className="button button-primary button-sm" autoFocus onClick={() => { close(); if (out.next) goTo(out.next.route, out.next.anchors) }}>{out.next.label}</button>
              : <button type="button" key="end" className="button button-primary button-sm" autoFocus onClick={close}>Fermer</button>}
          </div>
        </>
      ) : confirm ? <AskConfirm focus ask={ask} busy={busy} onCancel={back} onAccept={accept} />
        : <p className="muted" role="status">Un instant…</p>}
    </div>
  )
}
