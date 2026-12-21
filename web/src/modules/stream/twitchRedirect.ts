import { isLive } from '../../core/api'

/**
 * Adresse de retour à déclarer dans l'appli Twitch, en entier (port et chemin compris).
 * Twitch n'accepte http:// que pour « localhost » : 127.0.0.1 est réécrit, comme dans l'agent.
 * Si elle manque dans la console Twitch, Twitch renvoie sur la première adresse déclarée
 * (souvent http://localhost, port 80, où rien n'écoute) : « localhost a refusé la connexion ».
 */
export const twitchRedirect = () => isLive
  ? `${location.protocol}//${location.host.replace(/^127\.0\.0\.1(?=:|$)/, 'localhost')}/api/twitch/auth/callback`
  : 'http://localhost:8484/api/twitch/auth/callback'
