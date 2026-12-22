import { createContext, useContext } from 'react'
import type { ActionsState } from '../../core/types'
import type { AlertAction } from './actions'

export interface ActionsContextValue {
  state: ActionsState
  /** ouvre la fenêtre de confirmation */
  ask: (a: AlertAction) => void
}

/** null hors d'un <ActionsProvider>, ou tant que l'agent n'a pas répondu : aucun bouton affiché */
export const ActionsContext = createContext<ActionsContextValue | null>(null)
export const useActions = () => useContext(ActionsContext)
