import { useEffect, useRef, useState } from 'react'
import { IconGamepad, IconScissors, IconServer, IconShield, IconTwitch } from '../../components/icons'
import { logoUrl } from '../../components/logo'
import { closeWelcome, shouldShowWelcome } from './steps'

// Fenêtre de bienvenue, au démarrage de l'appli : ce que fait l'outil et par où commencer.
// <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer, fond assombri.
const modules = [
  { icon: <IconShield />, name: 'HUNE Security', text: 'ton PC est-il bien protégé ?' },
  { icon: <IconServer />, name: 'HUNE Network', text: 'ce qui le ralentit, et tes sauvegardes.' },
  { icon: <IconTwitch />, name: 'HUNE Studio', text: 'prépare et lance tes lives.' },
  { icon: <IconGamepad />, name: 'HUNE Gaming', text: 'ton temps de jeu, et de l’aide quand tu bloques.' },
  { icon: <IconScissors />, name: 'HUNE Editor', text: 'tes vidéos prêtes pour YouTube et TikTok.' },
]

export function WelcomeDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  const [hide, setHide] = useState(false)

  useEffect(() => {
    if (shouldShowWelcome()) ref.current?.showModal()
  }, [])

  const close = (to?: string) => {
    closeWelcome(hide)
    ref.current?.close()
    if (to) window.location.hash = to
  }

  return (
    <dialog ref={ref} className="welcome" aria-labelledby="welcome-title" onCancel={() => closeWelcome(hide)}>
      <div className="welcome-head">
        <img src={logoUrl} alt="" width={44} height={44} />
        <div>
          <h2 id="welcome-title">Bienvenue sur Hune</h2>
          <p className="muted">Ton PC, tes jeux et tes lives au même endroit. Tout reste sur ton PC.</p>
        </div>
      </div>
      <ul className="welcome-modules">
        {modules.map((m) => (
          <li key={m.name}>{m.icon}<span><b>{m.name}</b> : {m.text}</span></li>
        ))}
      </ul>
      <p className="welcome-next">
        <b>Pour bien démarrer</b>, relie Discord, Twitch et Steam. Tout est facultatif.
      </p>
      <div className="welcome-actions">
        <label className="check small"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Ne plus afficher au démarrage</label>
        <button type="button" className="button button-sm" onClick={() => close()}>Explorer d’abord</button>
        <button type="button" className="button button-primary button-sm" autoFocus onClick={() => close('#/setup')}>Configurer maintenant</button>
      </div>
    </dialog>
  )
}
