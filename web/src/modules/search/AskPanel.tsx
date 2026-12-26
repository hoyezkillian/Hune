// Ce que Hune va faire après une demande dans Ctrl+K : l'accord d'abord s'il en faut un, puis le bilan.
import { useEffect, useRef, useState } from 'react'
import { goTo } from '../../core/goto'
import { Markdown } from '../../components/Markdown'
import { LivePlan } from '../stream/LivePlan'
import type { Ask, Job } from './asks'
import { EveningPlan } from './EveningPlan'
import { runAsk, type Outcome } from './runAsk'

export type Doable = Exclude<Job, { kind: 'show' }>

export const attempt = (job: Doable): Promise<Outcome> => runAsk(job).catch((e: Error) =>
  ({ ok: false, lines: [e instanceof TypeError ? 'Hune ne répond pas. Est-il toujours ouvert ?' : e.message] }))

/** Une demande avec ce qu'on peut y changer. Rend à chaque affichage l'action telle qu'elle est réglée. */
function AskForm({ ask, busy, inside = false, onChange }: { ask: Ask; busy: boolean; /** une étape parmi d'autres, avec sa propre case */ inside?: boolean; onChange: (job: Doable, ready: boolean) => void }) {
  const { steps, close, warning } = ask.confirm ?? { steps: [], close: [], warning: undefined }
  const { job } = ask
  const [checked, setChecked] = useState(() => close.map((c) => c.checked))
  const closing = close.filter((_, i) => checked[i]).map((c) => c.program)
  const report = (j: Doable, ready = true) => onChange(j.kind === 'prepare-live' ? { ...j, close: closing } : j, ready)

  useEffect(() => {
    if (job.kind === 'apps') onChange({ ...job, close: closing }, job.open.length > 0 || closing.length > 0)
    else if (job.kind !== 'show' && job.kind !== 'prepare-live' && job.kind !== 'evening') onChange(job, true)
  })

  return (
    <>
      {job.kind === 'prepare-live' && <LivePlan job={job} busy={busy} onChange={report} />}
      {job.kind === 'evening' && <EveningPlan job={job} busy={busy} onChange={onChange} />}
      {steps.length > 0 && <ul className="ask-steps">{steps.map((s) => <li key={s}>{s}</li>)}</ul>}
      {close.length > (inside && job.kind === 'apps' ? 1 : 0) && (
        <fieldset disabled={busy} className="ask-close">
          <legend>À fermer</legend>
          {close.map((c, i) => (
            <label key={c.program.name} className="check">
              <input type="checkbox" checked={checked[i]} onChange={() => setChecked((l) => l.map((x, n) => (n === i ? !x : x)))} />
              {c.program.label}
            </label>
          ))}
        </fieldset>
      )}
      {warning && <p className="notice accent-warning small">{warning}</p>}
    </>
  )
}

/** Ce qui va se passer, ce qu'on peut décocher, et les deux boutons. Rend l'action telle que la personne l'a acceptée. */
/** Ce qu'un « oui » dit au micro ne suffit pas à lancer : tout ce qui ne se rattrape pas. Passer en
 *  direct ou arrêter son live reste possible, car c'est en jouant qu'on le demande. */
const byHand = (parts: Ask[]) => parts.some((p) => p.confirm?.danger && p.job.kind !== 'live-start' && p.job.kind !== 'live-stop')

export function AskConfirm({ ask, busy, focus = false, onCancel, onAccept, onDraft }: {
  ask: Ask; busy: boolean; /** prendre le clavier : jamais dans une page où l'on est en train d'écrire */ focus?: boolean
  onCancel: () => void; onAccept: (job: Doable) => void; /** l'action telle qu'elle est réglée en ce moment */ onDraft?: (job: Doable) => void
}) {
  const confirm = ask.confirm!
  const parts = ask.job.kind === 'chain' ? ask.job.asks : [ask]
  const missed = ask.job.kind === 'chain' ? ask.job.missed : []
  const jobs = useRef(parts.map((p) => p.job))
  const [ready, setReady] = useState(() => parts.map(() => true))
  const [off, setOff] = useState(() => parts.map(() => false))
  const usable = parts.map((_, i) => ready[i] && !off[i])

  const report = (i: number) => (job: Doable, ok: boolean) => {
    jobs.current[i] = job
    if (ready[i] !== ok) setReady((l) => l.map((x, n) => (n === i ? ok : x)))
    if (ask.job.kind !== 'chain') onDraft?.(job)
  }
  const accept = () => onAccept(ask.job.kind === 'chain'
    ? { ...ask.job, asks: parts.flatMap((p, i) => (usable[i] ? [{ ...p, job: jobs.current[i] }] : [])) }
    : jobs.current[0] as Doable)

  // Le clavier va sur le bouton sans faire défiler : la carte se lit depuis le début.
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus) row.current?.querySelector<HTMLButtonElement>(confirm.danger ? 'button' : '.button-primary')?.focus({ preventScroll: true })
  }, [focus, confirm.danger])

  return (
    <>
      {ask.job.kind !== 'chain' ? <AskForm ask={ask} busy={busy} onChange={report(0)} /> : (
        <ol className="ask-chain">
          {parts.map((p, i) => (
            <li key={p.id} className={off[i] ? 'is-off' : ''}>
              <label className="check"><input type="checkbox" checked={!off[i]} disabled={busy} onChange={() => setOff((l) => l.map((x, n) => (n === i ? !x : x)))} />{p.title}</label>
              {!off[i] && p.confirm && <AskForm inside ask={p} busy={busy} onChange={report(i)} />}
            </li>
          ))}
        </ol>
      )}
      {missed.length > 0 && <div className="notice small">{missed.map((m) => <p key={m}>{m}</p>)}</div>}
      <div ref={row} className="row-buttons ask-accept">
        <button type="button" className="button button-sm" data-answer="no" disabled={busy} onClick={onCancel}>Annuler</button>
        <button type="button" className="button button-primary button-sm" data-answer="yes" data-by-hand={byHand(parts) ? '' : undefined} disabled={busy || !usable.some(Boolean)} onClick={accept}>{busy ? 'En cours…' : confirm.button}</button>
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
          {out.text && <div className="ask-text"><Markdown text={out.text} /></div>}
          <div className="row-buttons">
            <button type="button" className="button button-sm" onClick={again}>Autre demande</button>
            {out.next
              ? <button type="button" key="next" className="button button-primary button-sm" autoFocus onClick={() => { const { next } = out; if (next && 'job' in next) attempt(next.job).then(setOut); else { close(); if (next) goTo(next.route, next.anchors) } }}>{out.next.label}</button>
              : <button type="button" key="end" className="button button-primary button-sm" autoFocus onClick={close}>Fermer</button>}
          </div>
        </>
      ) : confirm ? <AskConfirm focus ask={ask} busy={busy} onCancel={back} onAccept={accept} />
        : <p className="muted" role="status">Un instant…</p>}
    </div>
  )
}
