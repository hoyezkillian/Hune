import { useState } from 'react'
import { Card, StatusDot } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { closeCareApp, getDiagnosis, restartComputer } from '../../core/api'
import type { CareAction, CareDiagnosis } from '../../core/types'

/** « Pourquoi mon PC rame ? » : un clic, des causes en français simple et le bouton qui règle chacune. */
export function SlowCard({ onClean }: { onClean: () => void }) {
  const [diag, setDiag] = useState<CareDiagnosis | null>(null)
  const [confirmRestart, setConfirmRestart] = useState(false)
  // programme qui n'a pas voulu se fermer : on propose de forcer
  const [stubborn, setStubborn] = useState<CareAction | null>(null)
  const { busy, msg, run, clear } = useAction()

  const check = () => run(async () => {
    setConfirmRestart(false)
    setStubborn(null)
    setDiag(await getDiagnosis())
  })

  async function close(a: CareAction, force: boolean) {
    let closed = false
    const ok = await run(async () => { closed = (await closeCareApp(a.app, force)).closed })
    if (!ok) return
    setStubborn(closed ? null : a)
    if (closed) setDiag((d) => d && { ...d, findings: d.findings.map((f) => ({ ...f, actions: f.actions.filter((x) => x.app !== a.app || x.kind !== 'close'), text: f.actions.some((x) => x.app === a.app && x.kind === 'close') ? 'C’est fermé. Ton PC devrait déjà aller mieux : revérifie dans quelques secondes.' : f.text })) })
  }

  function act(a: CareAction) {
    clear()
    if (a.kind === 'clean') onClean()
    else if (a.kind === 'restart') setConfirmRestart(true)
    else close(a, false)
  }

  return (
    <Card title="Pourquoi mon PC rame ?" anchor="slow" flush>
      <div className="care-ask">
        <p>{diag ? <StatusDot status={diag.level} label={<b>{diag.headline}</b>} /> : 'Découvre ce qui ralentit ton PC, et quoi faire pour l’aider.'}</p>
        <button type="button" className={`button ${diag ? 'button-sm' : 'button-primary'}`} data-press="slow" disabled={busy} onClick={check}>
          {busy ? 'Un instant…' : diag ? 'Revérifier' : 'Trouver pourquoi'}
        </button>
      </div>
      {diag && diag.findings.length > 0 && (
        <ul className="items">
          {diag.findings.map((f) => (
            <li key={f.id} className={`accent-${f.level}`}>
              <b>{f.title}</b>
              <span className="muted">{f.text}</span>
              {f.actions.length > 0 && (
                <div className="row-buttons care-actions">
                  {f.actions.map((a) => stubborn?.app === a.app && a.kind === 'close' ? (
                    <div key={a.label} className="care-confirm" role="status">
                      <span>Il est encore ouvert. Regarde sa fenêtre : il te demande peut-être d’enregistrer.</span>
                      <button type="button" className="button button-sm" disabled={busy} onClick={() => close(a, true)}>Le fermer quand même (tu perdras ce qui n’est pas enregistré)</button>
                    </div>
                  ) : a.kind === 'restart' && confirmRestart ? (
                    <div key={a.label} className="care-confirm" role="alert">
                      <span>As-tu enregistré ton travail ? Le PC redémarre tout de suite.</span>
                      <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => run(restartComputer, 'Ton PC va redémarrer.')}>Oui, redémarrer</button>
                      <button type="button" className="button button-sm" onClick={() => setConfirmRestart(false)}>Annuler</button>
                    </div>
                  ) : (
                    <button key={a.label} type="button" className="button button-sm" disabled={busy} onClick={() => act(a)}>{a.label}</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {diag && diag.level === 'ok' && <p className="muted small pad-x">Si seul un jeu ou un site est lent, le problème vient sûrement de lui ou de ta connexion internet.</p>}
      {diag && diag.checked.length > 0 && <p className="muted small pad-x">Vérifié, tout va bien : {diag.checked.join(', ').toLowerCase()}.</p>}
      {msg && <p className={`small pad ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
    </Card>
  )
}
