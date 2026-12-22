import { useState } from 'react'
import { Help } from '../../components/Help'
import { reloadWhenAgentIsBack, requestElevation } from '../../core/api'

// Bouton « Relancer en admin » : l'agent se relance lui-même en administrateur
// (Windows affiche sa fenêtre de confirmation), ce qui débloque le journal de sécurité.
// Pendant la relance, la page perd l'agent une ou deux secondes puis se reconnecte seule.

type Step = 'idle' | 'asking' | 'restarting' | 'cancelled' | 'unsupported' | 'demo' | 'error'

const messages: Record<Exclude<Step, 'idle'>, string> = {
  asking: 'Clique sur « Oui » dans la fenêtre de Windows…',
  restarting: 'Hune redémarre, la page revient toute seule…',
  cancelled: 'Annulé : rien n’a changé.',
  unsupported: 'Fais-le à la main : clic droit sur Hune.exe › Exécuter en tant qu’administrateur.',
  demo: 'Disponible dans l’application. Ici, c’est la démo.',
  error: 'Ça n’a pas marché. Essaie : clic droit sur Hune.exe › Exécuter en tant qu’administrateur.',
}

export function ElevateButton() {
  const [step, setStep] = useState<Step>('idle')

  async function onClick() {
    setStep('asking')
    try {
      const result = await requestElevation()
      setStep(result)
      if (result === 'restarting') await reloadWhenAgentIsBack()
    } catch {
      setStep('error')
    }
  }

  const busy = step === 'asking' || step === 'restarting'
  return (
    <div className="elevate">
      <span className="row-buttons">
        <button type="button" className="button button-primary button-sm" onClick={onClick} disabled={busy}>
          Relancer en admin
        </button>
        <Help term="admin" />
      </span>
      {step !== 'idle' && <p className="muted small" role="status">{messages[step]}</p>}
    </div>
  )
}
