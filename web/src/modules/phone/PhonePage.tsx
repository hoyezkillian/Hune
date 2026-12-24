import { useState } from 'react'
import { HowTo } from '../../components/Help'
import { logoUrl } from '../../components/logo'
import { ntfyLink, phoneKind } from './link'
import { PhoneHelp } from './PhoneHelp'

// Page ouverte sur le téléphone par le QR code de la carte du téléphone, dans Réglages (site public).
// Elle ne parle à aucun serveur : elle guide seulement vers l'appli ntfy.

const android = 'https://play.google.com/store/apps/details?id=io.heckel.ntfy'
const iphone = 'https://apps.apple.com/app/ntfy/id1625396347'
// Sur iPhone, on conseille la version web de ntfy, posée sur l'écran d'accueil : ses notifications
// ne passent pas par Firebase, que ntfy.sh dépasse chaque heure (ticket ci-dessous, déc. 2026).
const web = 'https://ntfy.sh/app'
const outage = 'https://github.com/binwiederhier/ntfy/issues/2249'

export function PhonePage({ topic }: { topic: string }) {
  const kind = phoneKind(navigator.userAgent)
  const [copied, setCopied] = useState(false)
  const copy = () => navigator.clipboard?.writeText(topic).then(() => setCopied(true)).catch(() => setCopied(false))

  const testStep = <li><p>Quitte ntfy. Sur ton PC, clique sur <b>Tester</b> dans Hune, puis verrouille ton téléphone : la notification arrive dans une dizaine de secondes.</p></li>
  const code = (
    <>
      <code className="mono phone-code">{topic}</code>
      <button type="button" className="button button-primary" onClick={copy}>{copied ? 'Code copié' : 'Copier le code'}</button>
    </>
  )

  return (
    <main className="login" id="contenu">
      <div className="login-card phone-page">
        <img className="brand-mark" src={logoUrl} alt="" />
        <h1>Recevoir les alertes de Hune</h1>
        {kind === 'other' && <p><b>Sur Android</b></p>}
        {kind !== 'iphone' && (
          <ol>
            <li>
              <p>Installe l’appli gratuite <b>ntfy</b>. Aucun compte à créer.</p>
              <a className="button button-sm" href={android}>Google Play</a>
            </li>
            <li>
              <p>Reviens ici et touche ce bouton. Dans ntfy, reviens ensuite à la liste des abonnements et accepte les notifications.</p>
              <a className="button button-primary" href={ntfyLink(topic)}>Relier ce téléphone</a>
            </li>
            {testStep}
          </ol>
        )}
        {kind === 'other' && <p><b>Sur iPhone</b></p>}
        {kind !== 'android' && (
          <>
            <ol>
              <li><p>Copie ton code.</p>{code}</li>
              <li>
                <p>Ouvre ntfy. Touche <b>Partager</b>, puis <b>Sur l’écran d’accueil</b>. Aucun compte à créer.</p>
                <a className="button button-sm" href={web}>Ouvrir ntfy</a>
              </li>
              <li><p>Ouvre <b>ntfy</b> depuis ton écran d’accueil, pas depuis Safari. Dans son menu, touche <b>S’abonner au sujet</b>, colle ton code, puis touche <b>S’abonner</b>. Accepte les notifications ; si l’iPhone ne demande rien, touche <b>Accorder maintenant</b> dans le menu de ntfy.</p></li>
              {testStep}
            </ol>
            <p className="muted small">Ouvre ntfy au moins une fois par semaine, sinon il met les notifications en pause.</p>
            <HowTo title="Et l’appli ntfy de l’App Store ?">
              <p>Elle marche aussi : touche <b>+</b>, colle ton code, puis <b>Subscribe</b>. Mais en ce moment, elle rate une partie des notifications à cause d’une <a href={outage}>panne connue de ntfy</a>.</p>
              <p><a className="button button-sm" href={iphone}>App Store</a></p>
            </HowTo>
          </>
        )}
        <PhoneHelp kind={kind} />
        <p className="muted small">Garde cette page pour toi : ce code donne accès à tes alertes.</p>
      </div>
    </main>
  )
}
