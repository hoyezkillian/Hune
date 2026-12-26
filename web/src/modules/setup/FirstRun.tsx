import { useEffect } from 'react'
import type { Route } from '../../App'
import { tryPhrase } from '../assistant/try'
import { isLive } from '../../core/api'
import { getPrefs } from '../../core/prefs'
import { assistantSteps } from './assistantTour'
import { showGuide, useGuide } from './guide'
import { stepsFor } from './tourSteps'
import { shouldShowWelcome } from './steps'
import { Tour } from './Tour'
import { WelcomeDialog } from './WelcomeDialog'

/** Premier lancement : la question « Tu fais quoi avec ton PC ? », puis la visite guidée. */
export function FirstRun({ route }: { route: Route }) {
  const guide = useGuide()
  // Démo : seulement sur la vue d'ensemble, pour ne pas couper un lien direct vers une page.
  const right = isLive ? route !== 'setup' : route === 'overview'

  useEffect(() => {
    if (!right || !shouldShowWelcome()) return
    // Laisser finir l'animation d'entrée : la fenêtre passerait par-dessus.
    const id = setInterval(() => {
      if (document.querySelector('.splash')) return
      clearInterval(id)
      if (shouldShowWelcome()) showGuide({ view: 'ask' })
    }, 100)
    return () => clearInterval(id)
  }, [right])

  if (guide?.view === 'ask') return <WelcomeDialog />
  if (guide?.view === 'assistant') return <Tour steps={assistantSteps} onTry={tryPhrase} />
  if (guide?.view === 'tour') return <Tour steps={stepsFor(guide.profile, getPrefs().hidden)} />
  return null
}
