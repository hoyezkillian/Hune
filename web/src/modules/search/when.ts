// « demain à 21 h 30 », « vendredi à 20h », « le 28 décembre à 21h », « tomorrow at 9pm » : une date, dans les deux langues.
import { tokenize } from './match'

const DAYS = [['dimanche', 'sunday'], ['lundi', 'monday'], ['mardi', 'tuesday'], ['mercredi', 'wednesday'], ['jeudi', 'thursday'], ['vendredi', 'friday'], ['samedi', 'saturday']]
const MONTHS = [['janvier', 'january'], ['fevrier', 'february'], ['mars', 'march'], ['avril', 'april'], ['mai', 'may'], ['juin', 'june'], ['juillet', 'july'], ['aout', 'august'], ['septembre', 'september'], ['octobre', 'october'], ['novembre', 'november'], ['decembre', 'december']]
const month = MONTHS.flat().join('|')
/** Les mêmes, avec leurs accents, pour lire la phrase d'origine */
export const monthNames = String.raw`${month}|f[ée]vrier|ao[uû]t|d[ée]cembre`

export interface When {
  /** null : le jour est dit, pas l'heure */
  time: { hours: number; minutes: number } | null
  /** Minuit du jour demandé */
  day: Date
}

/** L'heure dite : « 21h30 », « 21 h », « 9pm », « 21:30 », « minuit ». null si aucune, ou impossible. */
export function readTime(raw: string): When['time'] {
  const text = raw.toLowerCase()
  if (/\bminuit\b|\bmidnight\b/.test(text)) return { hours: 0, minutes: 0 }
  if (/\bmidi\b|\bnoon\b/.test(text)) return { hours: 12, minutes: 0 }
  // « pendant 3 h » est une durée, pas une heure
  const clean = text.replace(/(?:pendant|durant|for|de)\s+\d{1,2}\s*(?:h|heures?|hours?|min\w*)(?!\d)/g, ' ')
  const m = /(?<!\d)(\d{1,2})\s*(?:(?:h|heures?|:)\s*(\d{2})?(?:\s*(am|pm))?|(am|pm))(?![\p{L}\d])/u.exec(clean) ?? /\b(?:à|at|a)\s+(\d{1,2})(?![\d/%])\b/.exec(clean)
  if (!m) return null
  let hours = Number(m[1])
  const minutes = Number(m[2] ?? 0)
  const half = m[3] ?? m[4]
  if (half === 'pm' && hours < 12) hours += 12
  if (half === 'am' && hours === 12) hours = 0
  return hours < 24 && minutes < 60 ? { hours, minutes } : null
}

/** null : la phrase ne donne ni jour ni heure. */
export function readWhen(raw: string, now: Date): When | null {
  const text = tokenize(raw).join(' ')
  const at = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)
  const time = readTime(raw)
  let day: Date | null = null
  const date = new RegExp(`\\b(\\d{1,2})(?:er|st|nd|rd|th)? (${month})\\b|\\b(${month}) (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(text)
  const slash = /(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/.exec(raw)
  const weekday = DAYS.findIndex((names) => names.some((n) => new RegExp(`\\b${n}\\b`).test(text)))
  // « le 31 à 20 h », sans le mois
  const alone = /\b(?:le|di|dimanche|the) (\d{1,2})(?:er|st|nd|rd|th)?\b(?! ?(?:h|heures?|min\w*|am|pm|janv|fev)\b)/.exec(text.replace(/\b(?:lun|mar|mercre|jeu|vendre|same)di\b/g, 'di').replace(/\b(\d{1,2}) ?h(?:\d{2})?\b/g, '$1 h'))
  if (/\bapres demain\b|\bday after tomorrow\b/.test(text)) day = at(2)
  else if (/\bdemain\b|\btomorrow\b/.test(text)) day = at(1)
  else if (/\b(?:ce soir|aujourd hui|cet apres midi|tonight|today|this evening|this afternoon)\b/.test(text)) day = at(0)
  else if (date) day = nextDate(Number(date[1] ?? date[4]), MONTHS.findIndex((m) => m.includes(date[2] ?? date[3])), now)
  else if (slash) day = nextDate(Number(slash[1]), Number(slash[2]) - 1, now)
  else if (alone && nextNumber(Number(alone[1]), now)) day = nextNumber(Number(alone[1]), now)
  else if (weekday >= 0) day = at((weekday - now.getDay() + 7) % 7 || 7) // « vendredi », dit un vendredi : le prochain
  if (!day && !time) return null
  if (!day) {
    // Seulement une heure : aujourd'hui, ou demain si elle est passée
    const today = at(0)
    today.setHours(time!.hours, time!.minutes)
    day = at(today > now ? 0 : 1)
  }
  return { day, time }
}

function nextDate(day: number, monthIndex: number, now: Date): Date | null {
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    const d = new Date(year, monthIndex, day)
    if (d.getMonth() !== monthIndex || d.getDate() !== day) return null
    if (d >= new Date(now.getFullYear(), now.getMonth(), now.getDate())) return d
  }
  return null
}

/** Le prochain « 31 » : ce mois-ci, ou le premier mois qui en a un */
function nextNumber(day: number, now: Date): Date | null {
  if (day < 1 || day > 31) return null
  for (let i = 0; ; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, day)
    if (d.getDate() === day && d >= new Date(now.getFullYear(), now.getMonth(), now.getDate())) return d
  }
}

/** « pendant 3 h », « for 90 minutes », en minutes ; null si rien n'est dit */
export function readLength(raw: string): number | null {
  const m = /(?:pendant|durant|for|de)\s+(\d{1,3})\s*(h|heures?|hours?|min\w*)(?:\s*(\d{2}))?(?![\p{L}\d])/iu.exec(raw)
  if (!m) return null
  const n = m[2].toLowerCase().startsWith('m') ? Number(m[1]) : Number(m[1]) * 60 + Number(m[3] ?? 0)
  return n >= 15 && n <= 1440 ? n : null
}
