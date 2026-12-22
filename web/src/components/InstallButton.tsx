import { useEffect, useState } from 'react'
import { IconDownload } from './icons'

// Chrome et Edge proposent d'installer le site comme une appli (fenêtre à part, icône dans
// la barre des tâches, barre de titre aux couleurs de l'outil). L'événement
// « beforeinstallprompt » arrive quand c'est possible : on montre alors le bouton.
interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function InstallButton() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault() // on garde l'invitation pour notre propre bouton
      setPrompt(e as InstallPrompt)
    }
    const onInstalled = () => setPrompt(null)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  if (!prompt) return null
  return (
    <button
      className="side-link"
      title="Installer l’appli"
      type="button"
      onClick={async () => {
        await prompt.prompt()
        await prompt.userChoice
        setPrompt(null)
      }}
    >
      <IconDownload />
      <span>Installer l’appli</span>
    </button>
  )
}
