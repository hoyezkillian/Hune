// Relier un téléphone à ntfy : le QR code affiché par le PC ouvre la page publique de Hune
// (PhonePage), qui guide selon le téléphone. On passe par elle plutôt que par une adresse
// ntfy:// dans le QR code : beaucoup d'appareils photo n'ouvrent que les adresses https.
// Le code est après le « # » : le navigateur ne l'envoie jamais au serveur du site.
import qrcode from 'qrcode-generator'

const PAGE = 'https://khoyez.me/Hune/#/phone/'
const TOPIC = /^hune(-[0-9a-z]{4}){4}$/ // même forme que newTopic (agent/internal/alerts/phone.go)

export const phoneUrl = (topic: string) => PAGE + topic

/** Le code contenu dans l'adresse de la page, null si ce n'en est pas un. */
export function topicFromHash(hash: string): string | null {
  const topic = hash.startsWith('#/phone/') ? hash.slice('#/phone/'.length) : ''
  return TOPIC.test(topic) ? topic : null
}

/** Ouvre l'appli ntfy (Android) et l'abonne : https://docs.ntfy.sh/subscribe/phone/#ntfy-links */
export const ntfyLink = (topic: string) => `ntfy://ntfy.sh/${topic}?display=Hune`

export type Phone = 'android' | 'iphone' | 'other'
export function phoneKind(userAgent: string): Phone {
  if (/android/i.test(userAgent)) return 'android'
  return /iphone|ipad|ipod/i.test(userAgent) ? 'iphone' : 'other'
}

/** Tracé SVG du QR code (un carré de 1 par case) et nombre de cases, bord blanc compris. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const border = 4 // bord vide demandé par la norme
  let d = ''
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + border} ${y + border}h1v1h-1z`
  return { size: n + 2 * border, d }
}
