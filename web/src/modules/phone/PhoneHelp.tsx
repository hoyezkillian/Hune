import { HowTo } from '../../components/Help'
import type { Phone } from './link'

/** ntfy reçoit le message, mais le téléphone n'affiche rien : quoi vérifier, du plus courant au plus rare. */
export function PhoneHelp({ kind = 'other', hint }: { kind?: Phone; hint?: string }) {
  return (
    <HowTo title="La notification ne s’affiche pas ?">
      {hint && (
        <p>
          Le message n’est même pas dans ntfy ? Ouvre l’abonnement et tire la liste vers le bas : sur iPhone, elle ne se met pas toujours à jour seule. Toujours rien ? Le code de l’abonnement doit finir par <b className="mono">{hint}</b>.
          Sinon, supprime-le, puis clique sur <b>Afficher le code</b> et scanne-le à nouveau. Le code change quand tu déconnectes ton téléphone.
        </p>
      )}
      {kind !== 'iphone' && (
        <>
          <p><b>Sur Android</b></p>
          <ol>
            <li>Quitte la page de l’abonnement dans ntfy : tant qu’elle est ouverte à l’écran, ntfy n’affiche pas de notification.</li>
            <li>Dans les paramètres du téléphone, Applications, <b>ntfy</b> : autorise les notifications.</li>
            <li>Dans ntfy, vérifie que les notifications ne sont pas <b>en sourdine</b>.</li>
            <li>Si elles arrivent en retard : dans l’abonnement, active la <b>livraison instantanée</b>, et retire ntfy de l’économie de batterie.</li>
          </ol>
        </>
      )}
      {kind !== 'android' && (
        <>
          <p><b>Sur iPhone</b></p>
          <ol>
            <li>Avec l’appli de l’App Store, c’est souvent une panne connue de ntfy : une partie des notifications se perd, surtout au début de chaque heure. Réessaie à la demie.</li>
            <li>Pour l’éviter, supprime cette appli, scanne à nouveau le QR code et suis les étapes : elles utilisent la version web de ntfy.</li>
            <li>Dans Réglages, Notifications, <b>ntfy</b> : autorise les notifications.</li>
            <li>Coupe le mode Ne pas déranger ou Concentration.</li>
          </ol>
        </>
      )}
    </HowTo>
  )
}
