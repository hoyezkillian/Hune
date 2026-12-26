// Dire une date comme on la dit : « demain à 20:00 ».
import type { NoticeSettings, Reminder } from '../../core/types'

const clock = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const days = (d: Date, now: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000)

/** Un moment à venir ou passé, avec le jour s'il en faut un */
export function dayText(at: Date, now: Date): string {
  const time = clock(at)
  switch (days(at, now)) {
    case 0: return `aujourd’hui à ${time}`
    case 1: return `demain à ${time}`
    case -1: return `hier à ${time}`
    default: return `${at.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à ${time}`
  }
}

/** Sur un rappel qui sonne : l'heure seule, ou le jour s'il a attendu */
export const dueText = (at: Date, now: Date) => (days(at, now) === 0 ? clock(at) : dayText(at, now))

export function repeatText(repeat: Reminder['repeat'], at: Date): string {
  if (!repeat) return ''
  return repeat === 'day' ? 'tous les jours' : `chaque ${at.toLocaleDateString('fr-FR', { weekday: 'long' })}`
}

/** Dit au moment de créer un rappel, car il allume une notification. null : pas sur un PC Windows. inHune : montré dans la page */
export function howText(s: NoticeSettings | null, inHune: boolean): string {
  if (!s || !(s.windows || s.game)) return inHune ? 'Il s’affichera dans Hune.' : 'Attention : tes rappels sont coupés dans les Réglages, rien ne s’affichera.'
  const way = s.windows ? (s.game ? 'Une notification Windows te préviendra, même en jeu.' : 'Une notification Windows te préviendra.') : 'Une petite carte te préviendra pendant tes jeux.'
  return `${way} ${s.sound ? 'Avec un son, que tes spectateurs peuvent entendre en live. ' : ''}Tu peux changer ça dans les Réglages.`
}

/** Pour <input type="datetime-local">, à l'heure du PC */
export const localValue = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

/** La prochaine heure ronde, à au moins 15 minutes d'ici */
export function nextHour(now: Date): Date {
  const d = new Date(now.getTime() + 15 * 60_000)
  d.setHours(d.getHours() + 1, 0, 0, 0)
  return d
}
