import { isStore } from '../../core/edition'
import { describe, needsAdmin, type AlertAction } from './actions'
import { useActions } from './context'

/** Bouton d'action d'une alerte. action null = rien à proposer, rien d'affiché. */
export function ActionButton({ action }: { action: AlertAction | null | undefined }) {
  const ctx = useActions()
  if (!ctx || !action) return null
  if (isStore && needsAdmin(action.kind)) return null // Windows refuserait
  const t = describe(action)
  return (
    <button type="button" className="button button-action" aria-label={t.title.replace(/ \?$/, '')} onClick={() => ctx.ask(action)}>
      {t.button}
    </button>
  )
}
