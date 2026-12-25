// Ce que Hune va faire après une demande dans Ctrl+K : l'accord d'abord s'il en faut un, puis le bilan.
import { useEffect, useRef, useState } from 'react'
import { goTo } from '../../core/goto'
import type { Ask, Job } from './asks'
import { runAsk, type Outcome } from './runAsk'

type Doable = Exclude<Job, { kind: 'show' }>

const attempt = (job: Doable): Promise<Outcome> => runAsk(job).catch((e: Error) =>
  ({ ok: false, lines: [e instanceof TypeError ? 'Hune ne répond pas. Est-il toujours ouvert ?' : e.message] }))

export function AskPanel({ ask, back, again, close }: { ask: Ask; back: () => void; again: () => void; close: () => void }) {
  // Figés à l'ouverture : OBS ou la liste des applis peuvent changer pendant qu'on lit.
  const { confirm } = ask
  const job = ask.job as Doable
  const [checked, setChecked] = useState(() => confirm?.close.map((c) => c.checked) ?? [])
  const [busy, setBusy] = useState(false)
  const [out, setOut] = useState<Outcome | null>(null)
  const started = useRef(false)

  // Rien à fermer ni à supprimer : pas besoin d'accord, on le fait tout de suite.
  useEffect(() => {
    if (confirm || started.current) return // une seule fois, même si React rejoue l'effet
    started.current = true
    attempt(job).then(setOut)
  }, [confirm, job])

  function accept() {
    if (started.current) return
    started.current = true
    setBusy(true)
    const close = confirm?.close.filter((_, i) => checked[i]).map((c) => c.program) ?? []
    attempt(job.kind === 'apps' || job.kind === 'prepare-live' ? { ...job, close } : job).then(setOut)
  }
  const nothing = job.kind === 'apps' && !job.open.length && !checked.some(Boolean)

  return (
    <div className="ask-panel" onKeyDown={(e) => { if (e.key === 'Enter' && e.repeat) e.preventDefault() }}>
      <h2>{out ? (out.ok ? 'C’est fait' : 'À vérifier') : ask.title}</h2>
      {out ? <div role="status">{out.lines.map((l) => <p key={l}>{l}</p>)}</div>
        : confirm ? (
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
          </>
        ) : <p className="muted" role="status">Un instant…</p>}
      <div className="row-buttons">
        {out ? (
          <>
            <button type="button" className="button button-sm" onClick={again}>Autre demande</button>
            {out.next
              ? <button type="button" key="next" className="button button-primary button-sm" autoFocus onClick={() => { close(); if (out.next) goTo(out.next.route, out.next.anchors) }}>{out.next.label}</button>
              : <button type="button" key="end" className="button button-primary button-sm" autoFocus onClick={close}>Fermer</button>}
          </>
        ) : confirm && (
          <>
            <button type="button" className="button button-sm" autoFocus={confirm.danger} disabled={busy} onClick={back}>Annuler</button>
            <button type="button" className="button button-primary button-sm" autoFocus={!confirm.danger} disabled={busy || nothing} onClick={accept}>{busy ? 'En cours…' : confirm.button}</button>
          </>
        )}
      </div>
    </div>
  )
}
