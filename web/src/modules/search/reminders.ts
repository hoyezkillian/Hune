// « Rappelle-moi de lancer le live à 20 h », « remind me in 10 minutes to stretch » : ce qu'il faut rappeler,
// quand, et si ça revient. Lu sur la phrase d'origine, dans les deux langues, sans IA.
//
// Règles à garder :
//  - l'heure ne se cherche qu'au début ou à la fin : « regarder le match de 21 h » reste entier ;
//  - dans le doute on demande l'heure, on n'en invente jamais une ;
//  - « préviens-moi quand… » n'est pas un rappel : Hune ne promet pas de surveiller ;
//  - la carte et la réponse redisent toujours le jour et l'heure compris.
import type { Reminder, Reminders } from '../../core/types'
import { tokenize } from './match'
import { readTime, readWhen } from './when'
import { named } from './words'

type Repeat = Reminder['repeat']
export type RemindAsk =
  | { kind: 'add'; text: string; at: Date; repeat: Repeat }
  | { kind: 'list' } | { kind: 'clear' } | { kind: 'remove'; id: string; text: string }
  /** Compris, mais il manque quelque chose */
  | { kind: 'hour' } | { kind: 'past' } | { kind: 'often' } | { kind: 'far' } | { kind: 'which' } | { kind: 'none' }

// ── « rappelle-moi », et ses variantes ──

const please = String.raw`(?:(?:(?:ok|hey|dis|eh)\s+)?hune\s*[,:]?\s+)?(?:(?:peux[- ]tu|tu peux|pourrais[- ]tu|tu pourrais|est[- ]ce que tu peux|(?:can|could|will) you|please|stp|il faut|je veux que tu|j['’]aimerais que tu)\s+)*`
/** Sans heure, « rappelle-moi de… » devient une note (deeds.ts). */
const softly = String.raw`(?:rappel(?:le|er)[- ]moi|rappelez[- ]moi|me\s+rappel(?:er|les?)|remind\s+me)`
const tell = String.raw`(?:pr[ée]v(?:iens|enez)[- ]moi|avertis(?:sez)?[- ]moi|notifie[- ]moi|me\s+(?:pr[ée]venir|pr[ée]viennes|notifier)|m['’]avertir|r[ée]veille[- ]moi|me\s+r[ée]veiller|wake\s+me(?:\s+up)?|fais[- ]moi\s+penser|me\s+faire\s+penser|(?:alert|notify|ping|warn)\s+me)`
const set = String.raw`(?:mets|mettre|met|ajoute[rz]?|cr[ée]e[rz]?|programme[rz]?|fais|lance|add|set|create|make|start)(?:[- ]moi|\s+me)?\s+(?:(?:un|une|a|an)\s+)?(?:nouve(?:au|lle)\s+|new\s+)?(?:rappel|alarme|minuteur|minuterie|r[ée]veil|reminder|alarm|timer)(?!\p{L})`
const bare = String.raw`(?:rappel|minuteur|reminder|timer)(?=\s*:|\s+(?:de|dans|à|a|pour|in|at|to|for)\s|\s+\d)`
const start = new RegExp(String.raw`^\s*${please}(?:(${softly})|(${tell})|(${set}|${bare}))(?!\p{L})\s*[,:]?\s*`, 'iu')

/** La phrase est dictée jusqu'au bout : « rappelle-moi de fermer Chrome et lancer OBS » */
export const isReminder = (raw: string) => start.test(raw)

// ── Quand ──

const digits: Record<string, number> = { un: 1, une: 1, a: 1, an: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, onze: 11, eleven: 11, douze: 12, twelve: 12, quinze: 15, fifteen: 15, vingt: 20, twenty: 20, trente: 30, thirty: 30 }
const num = String.raw`(?:\d{1,3}|${Object.keys(digits).join('|')})`
const value = (s: string) => digits[s.toLowerCase()] ?? Number(s)

const weekday = String.raw`(?:(?:lun|mar|mercre|jeu|vendre|same)di|dimanche|(?:mon|tues|wednes|thurs|fri|satur|sun)day)`
const month = String.raw`(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|january|february|march|april|may|june|july|august|september|october|november|december)`
/** « le 31 », sans le mois : jamais « le 20 h » */
const number = String.raw`(?:[12]\d|3[01]|0?[1-9])(?:er)?(?!\s*(?:h|heures?|:|\d|am|pm|min\w*|\/)(?!\p{L}))`
const part = String.raw`(?:du\s+|au\s+|ce\s+|cet\s+|in\s+the\s+|de\s+l['’]\s*)?(?:matin|soir|apr[èe]s[- ]midi|morning|evening|afternoon|night)`

const units: [RegExp, number][] = [[/^sec/i, 1 / 60], [/^m/i, 1], [/^h/i, 60], [/^[jd]/i, 1440], [/./, 10_080]]
const unit = String.raw`(?:secondes?|seconds?|sec|minutes?|mins?|mn|heures?|hours?|hrs?|h|jours?|days?|semaines?|weeks?)`
const delays: [string, (m: RegExpExecArray) => number][] = [
  [String.raw`trois\s+quarts\s+d['’]\s*heures?`, () => 45],
  [String.raw`(?:un\s+)?quart\s+d['’]\s*heure|a\s+quarter\s+of\s+an\s+hour`, () => 15],
  [String.raw`(?:une\s+)?demi(?:e)?[- ]heure|half\s+an\s+hour|a\s+half\s+hour`, () => 30],
  [String.raw`an\s+hour\s+and\s+a\s+half`, () => 90],
  [String.raw`(${num})\s*(${unit})(?:\s+(?:et\s+(demie?|quart)|and\s+a\s+(half))|\s*(?:et\s+|and\s+)?(\d{1,2})(?:\s*(?:minutes?|mins?|mn))?)?`, (m) => {
    const each = units.find(([re]) => re.test(m[2]))![1]
    return value(m[1]) * each + (m[3] || m[4] ? each * (m[3] === 'quart' ? 0.25 : 0.5) : Number(m[5] ?? 0))
  }],
]

const clock = String.raw`(?:${num}\s*(?:heures?|h)(?:\s*\d{2})?|\d{1,2}\s*:\s*\d{2}|\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.?|p\.m\.?)|midi|minuit|noon|midnight)(?:\s+et\s+(?:demie?|quart)|\s+moins\s+(?:le\s+)?quart)?(?:\s+(?:pile|sharp|o['’]?clock))?`
const hour = String.raw`(?:(?:à|a|vers|pour|d[èe]s|ce|at|by|around|for)\s+)?${clock}|(?:à|at)\s+\d{1,2}(?:\s+o['’]?clock)?`
const day = String.raw`(?:(?:pour|d[èe]s|for|by)\s+)?(?:apr[èe]s[- ]demain|(?:the\s+)?day\s+after\s+tomorrow|demain|tomorrow|aujourd['’]\s*hui|today|ce\s+soir|cet\s+apr[èe]s[- ]midi|ce\s+matin|cette\s+nuit|tonight|this\s+(?:morning|evening|afternoon)|(?:(?:le|ce|on|this|next)\s+)?${weekday}(?:\s+(?:prochain|next)|\s+${number})?|(?:le\s+|on\s+)?(?:the\s+)?\d{1,2}(?:er|st|nd|rd|th)?\s+(?:of\s+)?${month}|(?:on\s+)?${month}\s+\d{1,2}(?:st|nd|rd|th)?|(?:le|on)\s+\d{1,2}\/\d{1,2}|le\s+${number}|(?:on\s+)?the\s+\d{1,2}(?:st|nd|rd|th))(?:\s+${part})?|${part}`
const often = String.raw`tous\s+les\s+(?:jours|matins|soirs)|chaque\s+(?:jour|matin|soir|semaine)|toutes\s+les\s+semaines|every\s*(?:day|morning|evening|night|week)|each\s+(?:day|morning|evening|night|week)|daily|weekly|tous\s+les\s+${weekday}s|chaque\s+${weekday}|(?:every|each)\s+${weekday}|on\s+${weekday}s`
/** Répétitions que Hune ne sait pas faire : le dire, plutôt que de prévenir une seule fois. */
const tooOften = /(?<!\p{L})(?:every\s+weekday|weekdays|en\s+semaine|jours\s+de\s+la\s+semaine|(?:tous\s+les|chaque)\s+(?:mois|ans?|heures?|\d+)|toutes\s+les\s+(?:heures|minutes|\d+|deux|trois|dix)|every\s+(?:month|year|hour|minute|other|\d+|two|three|ten)|(?:tous|toutes)\s+les\s+week[- ]?ends?|every\s+weekend)(?!\p{L})/iu

interface Found { delay?: number; hour?: string; day?: string; repeat?: string }

/** Enlève au début et à la fin tout ce qui dit quand. Ce qui reste est à rappeler. */
function peel(raw: string): { text: string; found: Found } {
  const found: Found = {}
  let text = raw.replace(/[\s.!?…]+$/, '')
  // Collé à « de » ou « pendant », ce n'est pas l'heure du rappel : « le match de 21 h », « jouer pendant 2 h »
  const glued = /(?:^|\s)(?:de|du|des|d['’]|pendant|durant|depuis|of|from|during|until|jusqu['’]?[àa]?|the|le|la)\s*$/iu
  const cut = (source: string, keep: (m: RegExpExecArray) => void): boolean => {
    for (const re of [new RegExp(String.raw`(?:^|[\s,]+)(?:${source})\s*$`, 'iu'), new RegExp(String.raw`^\s*(?:${source})(?![\p{L}\d])[\s,:]*`, 'iu')]) {
      const m = re.exec(text)
      if (!m) continue
      const rest = m.index ? text.slice(0, m.index) : text.slice(m[0].length)
      if (m.index && glued.test(rest)) continue
      keep(m)
      text = rest
      return true
    }
    return false
  }
  for (let again = true; again;) {
    again = cut(String.raw`(?:s['’]il te pla[iî]t|stp|svp|please|merci|thanks|thank you)`, () => {})
    if (found.delay === undefined && !found.hour) {
      for (const [source, minutes] of delays) {
        if (!cut(String.raw`(?:dans|d['’]ici|in|after)\s+(?:${source})`, () => {})) continue
        const m = new RegExp(source, 'iu').exec(raw.slice(raw.search(new RegExp(String.raw`(?<!\p{L})(?:dans|d['’]ici|in|after)\s+(?:${source})`, 'iu'))))
        found.delay = m ? minutes(m) : 0
        again = true
        break
      }
    }
    if (!found.repeat) again = cut(often, (m) => { found.repeat = m[0] }) || again
    if (!found.hour) again = cut(hour, (m) => { found.hour = m[0] }) || again
    if (!found.day || new RegExp(String.raw`^\W*(?:${part})\W*$`, 'iu').test(found.day)) again = cut(day, (m) => { found.day = `${m[0]} ${found.day ?? ''}` }) || again
  }
  return { text, found }
}

function clockOf(text: string): { hours: number; minutes: number } | null {
  let plain = text.toLowerCase().replace(/([ap])\.m\.?/, '$1m').replace(/(\d)\.(\d{2})/, '$1:$2')
  plain = plain.replace(new RegExp(String.raw`(?<!\p{L})(${Object.keys(digits).join('|')})(?=\s*h(?:eures?)?(?!\p{L}))`, 'iu'), (w) => String(value(w)))
  const bare = /^\W*(?:à|at)\s+(\d{1,2})(?:\s+o['’]?clock)?\W*$/.exec(plain)
  const t = bare ? { hours: Number(bare[1]), minutes: 0 } : readTime(plain)
  if (!t || t.hours > 23) return null
  if (/et\s+demie?/.test(plain)) t.minutes = 30
  else if (/et\s+quart/.test(plain)) t.minutes = 15
  else if (/moins\s+(?:le\s+)?quart/.test(plain)) return { hours: (t.hours + 23) % 24, minutes: 45 }
  return t
}

function moment({ delay, hour: said, day: on = '', repeat: often = '' }: Found, english: boolean, now: Date): Date | 'hour' | 'past' {
  if (delay !== undefined && delay < 1440) return new Date(now.getTime() + Math.max(delay, 1 / 60) * 60_000)
  const days = delay !== undefined ? Math.round(delay / 1440) : 0
  if (!said) {
    if (!days) return 'hour'
    const at = new Date(now)
    at.setDate(at.getDate() + days)
    return at
  }
  const time = clockOf(said)
  if (!time) return 'hour'
  const context = `${on} ${often}`
  const evening = /soir|evening|tonight|night|nuit/i.test(context)
  const afternoon = /apr[èe]s[- ]midi(?!\p{L})|afternoon/iu.test(context)
  const morning = /matin|morning/i.test(context)
  const loose = english && !evening && !afternoon && !morning && time.hours >= 1 && time.hours <= 12 && !/am|pm|noon|midnight|\dh/i.test(said)
  if ((afternoon && time.hours < 12) || (evening && time.hours >= 5 && time.hours < 12)) time.hours += 12
  // Le jour seul : l'heure n'est pas dans ce morceau
  const wanted = readWhen(`${on} ${often}`.replace(/(?<=di|day|dimanche)s(?!\p{L})/giu, ''), now)?.day
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, time.hours, time.minutes)
  if (wanted) at.setFullYear(wanted.getFullYear(), wanted.getMonth(), wanted.getDate())
  // « ce soir à minuit », « demain soir à 1 h » : c'est déjà le lendemain
  if ((evening && time.hours < 5 && !/cette nuit/i.test(on)) || (time.hours === 0 && /aujourd|today/i.test(on))) at.setDate(at.getDate() + 1)
  const isWeekday = new RegExp(weekday, 'i').test(often)
  // « chaque samedi à 20 h », dit un samedi matin : dès ce soir
  if (isWeekday && at.getTime() - now.getTime() > 7 * 86_400_000) at.setDate(at.getDate() - 7)
  if (at > now) return at
  // « at 8 », dit à midi : 8 heures du soir
  if (loose && time.hours < 12 && !days) {
    const later = new Date(at)
    later.setHours(at.getHours() + 12)
    if (later > now) return later
  }
  if (often && /semaine|week/i.test(often)) at.setDate(at.getDate() + 7)
  else if (!wanted || (/cette nuit|tonight/i.test(on) && time.hours < 8) || (often && !isWeekday)) at.setDate(at.getDate() + 1)
  return at > now ? at : 'past'
}

function add(raw: string, now: Date): RemindAsk | null {
  const m = start.exec(raw)
  if (!m) return null
  const [head, soft, notify] = m
  const english = /remind|timer|alarm(?!e)|(?:alert|notify|ping|warn)\s+me/i.test(head)
  let rest = raw.slice(head.length)
  if (/^(?:quand|si|d[èe]s que|lorsque|when|if|once|whenever|as soon as)(?!\p{L})/iu.test(rest)) return null
  // « un minuteur de 10 minutes »
  if (/minut|timer/i.test(head)) rest = rest.replace(new RegExp(String.raw`^(?:(?:de|d['’]|pour|for|of)\s*)?(?=${num}\s*${unit})`, 'iu'), String.raw`dans `)
  // Une citation reste telle quelle
  let { text, found } = peel(rest)
  if (tooOften.test(text)) return { kind: 'often' }
  text = text.trim().replace(/^(?:que|de|about|that|to|pour|:|,)(?=\s)\s*|^(?:qu|d)['’]\s*/iu, '')
  // « rappelle-moi de, demain à 20 h, lancer le live » : encore une fois après « de »
  if (!found.hour && found.delay === undefined) {
    const more = peel(text)
    text = more.text.trim()
    found = { ...found, ...more.found }
  }
  text = text.replace(/^[«"“\s:,]+|[»"”\s,;:]+$/g, '').replace(/\s+(?:pour|for|vers|et|and)$/i, '')
  let at = moment(found, english, now)
  // « remind me to start the stream at 8pm and close Chrome » : l'heure est au milieu, le texte reste entier
  if (at === 'hour' && !found.day && !found.repeat) {
    const middle = readTime(text) ? readWhen(text, now) : null
    if (middle?.time) {
      at = new Date(middle.day)
      at.setHours(middle.time.hours, middle.time.minutes)
      if (at <= now) at = 'past'
    }
  }
  if (at === 'hour') {
    // Rien ne parle de temps : une note pour « rappelle-moi », rien pour « préviens-moi »
    return !found.day && !found.repeat && (soft || notify) ? null : { kind: 'hour' }
  }
  if (at === 'past') return { kind: 'past' }
  if (at.getTime() - now.getTime() > 700 * 86_400_000) return { kind: 'far' }
  if (found.delay === undefined || found.delay >= 1440) at.setSeconds(0, 0)
  const weekly = found.repeat && (new RegExp(weekday, 'i').test(found.repeat) || /semaine|week/i.test(found.repeat))
  const clean = text ? text.slice(0, 1).toUpperCase() + text.slice(1, 200) : 'C’est l’heure !'
  return { kind: 'add', text: clean, at, repeat: !found.repeat ? '' : weekly ? 'week' : 'day' }
}

// ── Les voir, les supprimer ──

const show = /^(?:(?:montre|affiche|ouvre|liste|donne|dis|voir|vois|quels sont|quel est|c est quoi|ai je|j ai|est ce que j ai|show|list|tell|open|see|what are|whats|what is|do i have|have i got)(?: moi| me)? )?(?:(?:tous|les|mes|mon|des|un|all|my|the|any) )*(?:prochains? |next |upcoming )?(?:rappels?|reminders?)(?: prevus?| aujourd hui| today| a venir| en cours| coming up)?(?: stp| please)?$/
const remove = /^(?:supprime|supprimer|annule|annuler|efface|effacer|enleve|enlever|retire|retirer|vide|delete|cancel|remove|clear|erase) (.*\b(?:rappels?|reminders?)\b.*)$/

function manage(raw: string, reminders: Reminders | null | undefined, now: Date): RemindAsk | null {
  const text = tokenize(raw).join(' ')
  if (show.test(text) && !/^(?:un |a )?(?:rappel|reminder)$/.test(text)) return { kind: 'list' }
  const what = remove.exec(text)?.[1]
  if (!what || /\b(?:pas|not|sauf|except|pense bete)\b/.test(text)) return null
  const all = [...(reminders?.reminders ?? []), ...(reminders?.rung ?? [])]
  if (!all.length) return { kind: 'none' }
  const about = what.split(' ').filter((w) => !/^(?:rappels?|reminders?|le|la|les|l|mon|mes|ma|de|du|des|d|pour|a|the|my|to|for|at|about|of|qui|dit|prochain|next|tous|all|stp|please|\d{1,2}(?:h\d*|am|pm)?|h|heures?|demain|tomorrow|soir|ce)$/.test(w))
  const when = readWhen(raw.replace(/(?<!\p{L})de\s+(?=\d)/iu, ''), now) // « le rappel de 20 h »
  if (!about.length && !when && /\b(?:rappels|reminders)\b/.test(what)) return { kind: 'clear' }
  const same = (r: { at: string }) => {
    const d = new Date(r.at)
    return !when || ((!when.time || (d.getHours() === when.time.hours && d.getMinutes() === when.time.minutes)) && (!/demain|tomorrow|di\b|day\b|soir/i.test(raw) || d.toDateString() === when.day.toDateString()))
  }
  const left = all.filter(same)
  const one = about.length ? named(about, left, (r) => r.text) : left.length === 1 || /\b(?:prochain|next)\b/.test(what) ? left[0] : null
  if (one) return { kind: 'remove', id: one.id, text: one.text }
  return { kind: about.length || !left.length ? 'none' : 'which' }
}

export const readReminder = (raw: string, now: Date, reminders?: Reminders | null): RemindAsk | null => manage(raw, reminders, now) ?? add(raw, now)
