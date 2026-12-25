// Changer de langue : retenue dans ce navigateur et, dans l'appli, par Hune lui-même
// (icône près de l'horloge, alertes et fenêtre de lancement suivent), puis la page se recharge.
import { rememberLanguage, type Language } from '../i18n'
import { isLive, send } from './api'

export async function setLanguage(language: Language) {
  if (isLive) await send('PUT', '/api/language', { language })
  rememberLanguage(language)
  location.reload()
}
