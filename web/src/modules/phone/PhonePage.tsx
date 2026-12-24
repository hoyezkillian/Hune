import { useState } from 'react'
import { logoUrl } from '../../components/logo'
import { ntfyLink, phoneKind } from './link'

// Page ouverte sur le téléphone par le QR code de la carte du téléphone, dans Réglages (site public).
// Elle ne parle à aucun serveur : elle guide seulement vers l'appli ntfy.

const android = 'https://play.google.com/store/apps/details?id=io.heckel.ntfy'
const iphone = 'https://apps.apple.com/app/ntfy/id1625396347'

export function PhonePage({ topic }: { topic: string }) {
  const kind = phoneKind(navigator.userAgent)
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(topic).then(() => setCopied(true)).catch(() => setCopied(false))

  return (
    <main className="login" id="contenu">
      <div className="login-card phone-page">
        <img className="brand-mark" src={logoUrl} alt="" />
        <h1>Recevoir les alertes de Hune</h1>
        <ol>
          <li>
            <p>Installe l’appli gratuite <b>ntfy</b>. Aucun compte à créer.</p>
            <div className="row-buttons">
              {kind !== 'iphone' && <a className="button button-sm" href={android}>Google Play</a>}
              {kind !== 'android' && <a className="button button-sm" href={iphone}>App Store</a>}
            </div>
          </li>
          {kind !== 'iphone' && (
            <li>
              <p>Reviens ici et touche ce bouton{kind === 'other' && ' (sur Android)'}. Accepte les notifications.</p>
              <a className="button button-primary" href={ntfyLink(topic)}>Relier ce téléphone</a>
            </li>
          )}
          {kind !== 'android' && (
            <li>
              <p>{kind === 'other' && 'Sur iPhone : '}Copie ce code. Dans ntfy, touche <b>+</b>, colle-le, puis touche <b>Subscribe</b>. Accepte les notifications.</p>
              <code className="mono phone-code">{topic}</code>
              <button type="button" className="button button-primary" onClick={copy}>{copied ? 'Code copié' : 'Copier le code'}</button>
            </li>
          )}
          <li><p>Sur ton PC, clique sur <b>Tester</b> dans Hune : une notification doit arriver.</p></li>
        </ol>
        <p className="muted small">Garde cette page pour toi : ce code donne accès à tes alertes.</p>
      </div>
    </main>
  )
}
