// Le serveur en quelques mots : son état, et ce qui demande ton attention.
import type { Machine, ServerState } from '../../core/types'

/** Ce qui demande ton attention sur le serveur ; vide pour un PC, ou si tout va bien. */
export function watchList({ server }: Machine): string[] {
  if (!server) return []
  const out = server.failed.map((name) => `Service en panne : ${name}`)
  if (server.reboot) out.push('Une mise à jour attend un redémarrage')
  return out
}

/** L'état en une phrase, pour la ligne du service et pour la carte */
export function serverStatus(s: ServerState): string {
  if (!s.linked) return 'Tu as un serveur Linux à la maison ? Vois-le à côté de ton PC.'
  if (!s.enabled) return `${s.name} est relié, mais masqué.`
  if (s.status === 'online') return `${s.name} est relié et répond.`
  if (s.status === 'offline') return s.error || `${s.name} ne répond pas.`
  return `Connexion à ${s.name}…`
}
