import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isLive, runBackup, useActionsState, runAction } from '../../core/api'
import { describe, rightsNote, type AlertAction } from './actions'
import { ActionsContext } from './context'

// Une page qui affiche des alertes s'entoure de <ActionsProvider> : il lit une seule fois la
// liste des adresses bloquées et porte la fenêtre de confirmation, commune à tous les boutons.

type Step = { at: 'confirm' } | { at: 'busy' } | { at: 'done'; ok: boolean; text: string }

export function ActionsProvider({ children, onDone }: { children: ReactNode; onDone?: () => void }) {
  const { data: state, reload } = useActionsState()
  const [action, setAction] = useState<AlertAction | null>(null)

  return (
    <ActionsContext.Provider value={state && { state, ask: setAction }}>
      {children}
      {action && state && (
        <ActionDialog
          key={`${action.kind} ${action.target}`}
          action={action}
          note={rightsNote(action, state)}
          onDone={() => { reload(); onDone?.() }}
          onClose={() => setAction(null)}
        />
      )}
    </ActionsContext.Provider>
  )
}

async function perform(a: AlertAction): Promise<string> {
  if (!isLive) return 'C’est une démo : dans l’application, Hune l’aurait fait pour de vrai.'
  if (a.kind === 'backup') {
    await runBackup(a.target)
    return 'Sauvegarde lancée. Le résultat s’affichera dans HUNE Network.'
  }
  return (await runAction(a.kind, a.target)).message
}

function ActionDialog({ action, note, onDone, onClose }: { action: AlertAction; note: string | null; onDone: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<Step>({ at: 'confirm' })
  // Texte figé à l'ouverture : la liste derrière peut changer une fois l'action faite.
  const [text] = useState(() => describe(action))
  const [rights] = useState(note)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])

  async function go() {
    setStep({ at: 'busy' })
    try {
      setStep({ at: 'done', ok: true, text: await perform(action) })
      onDone()
    } catch (e) {
      setStep({ at: 'done', ok: false, text: e instanceof TypeError ? 'Hune ne répond pas : est-il toujours lancé ?' : (e as Error).message })
    }
  }

  return (
    // <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer
    <dialog ref={ref} className="action-dialog" aria-labelledby="action-title" onClose={onClose}>
      <h2 id="action-title">{step.at === 'done' ? (step.ok ? 'C’est fait' : 'Ça n’a pas marché') : text.title}</h2>
      {step.at === 'done' ? <p role="status">{step.text}</p> : (
        <>
          <p>{text.body}</p>
          {text.warning && <p className="notice accent-warning small">{text.warning}</p>}
          {rights && <p className="muted small">{rights}</p>}
        </>
      )}
      <div className="row-buttons">
        {step.at === 'done' ? (
          <button type="button" className="button button-primary button-sm" autoFocus onClick={() => ref.current?.close()}>Fermer cette fenêtre</button>
        ) : (
          <>
            <button type="button" className="button button-sm" autoFocus onClick={() => ref.current?.close()}>Annuler</button>
            <button type="button" className="button button-primary button-sm" onClick={go} disabled={step.at === 'busy'}>{step.at === 'busy' ? 'En cours…' : text.confirm}</button>
          </>
        )}
      </div>
    </dialog>
  )
}
