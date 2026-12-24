import { useEffect, useRef, useState } from 'react'
import { logoUrl } from '../../components/logo'
import { moduleGroups } from '../../core/modules'
import { closeWelcome, shouldShowWelcome } from './steps'

// Fenêtre de bienvenue, au démarrage de l'appli : ce que fait l'outil et par où commencer.
// <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer, fond assombri.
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
          <p className="muted">Ton PC, tes jeux et tes lives, enfin au même endroit. Sans compte Hune à créer.</p>
        </div>
      </div>
      <ul className="welcome-modules">
        {moduleGroups.flatMap((g) => g.modules).map((m) => (
          <li key={m.id}>{m.icon}<span><b>{m.name}</b> : {m.can[0].charAt(0).toLowerCase() + m.can[0].slice(1)}.</span></li>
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
