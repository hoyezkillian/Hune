// « fais mon planning de la soirée » : Hune propose des heures, à partir du live prévu, des jeux et des
// objectifs, ou de ce que dit la phrase (« … : manger à 20 h, film à 21 h »). Sans IA, dans les deux langues.
// La carte (EveningPlan.tsx) se corrige avant d'accepter ; rien n'est gardé sans un oui.
import type { AskContext, Understood } from './asks'
import { suggest } from '../gaming/tonight'
import { gameIn } from './deeds'
import { tokenize } from './match'
import { readTime } from './when'

/** `at` : « 20:30 » */
export interface Step { at: string; text: string }

const start = /^\s*(?:(?:hune[\s,]+)?(?:tu peux|peux[- ]tu|can you|could you|please)\s+)?(?:me\s+)?(?:fais|fait|faire|cr[ée]e[rz]?|pr[ée]pare[rz]?|organise[rz]?|planifie[rz]?|pr[ée]vois|propose[rz]?|donne|make|create|prepare|organi[sz]e|plan|give|build)(?:[- ]moi| me)?\s+(?:(?:un|une|mon|ma|le|la|a|an|my|the)\s+)?(?:(?:petit|little)\s+)?/iu
const evening = /^(?:(?:planning|planing|plan|programme|emploi du temps|schedule|program)\s+(?:(?:de|pour|for|of)\s+)?(?:(?:la|ma|cette|ce|my|the|this)\s+)?(?:soir(?:[ée]e)?|demain soir|evening|night|tonight|tomorrow (?:evening|night))|soir[ée]e|(?:evening|night)\s+(?:plan|schedule|program)|evening|night)(?!\p{L})\s*/iu
/** « … : manger à 20 h, lancer le live à 21 h » : la suite est dictée, chain.ts n'y cherche pas d'autre demande. */
export const startsEvening = (raw: string) => start.test(raw) && evening.test(raw.replace(start, '')) && raw.includes(':')

const minutesOf = (at: string) => { const [h, m] = at.split(':').map(Number); return (h < 6 ? h + 24 : h) * 60 + m }
const clock = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
/** Dans l'ordre de la soirée : 00:30 vient après 23:00. */
export const inOrder = (steps: Step[]) => steps.filter((s) => s.text.trim() && /^\d\d:\d\d$/.test(s.at)).sort((a, b) => minutesOf(a.at) - minutesOf(b.at))

const upper = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1)
const spoken = (raw: string): number | null => { const t = readTime(raw); return t && minutesOf(`${t.hours}:${t.minutes}`) }
const hour = String.raw`(?:\d{1,2}\s*(?:h(?:eures?)?|:|am|pm)?\s*(?:\d{2})?\s*(?:am|pm)?|minuit|midnight)`
const lasting: [RegExp, number][] = [[/\bfilm|movie/i, 120], [/s[ée]rie|episode|épisode|show/i, 45], [/mang|repas|d[îi]n|cuisin|eat|dinner|cook/i, 45], [/douche|shower|pause|break/i, 15], [/live|stream/i, 180]]
const lengthOf = (text: string, ctx: AskContext) => lasting.find(([re]) => re.test(text))?.[1] ?? (Math.min(gameIn(text.replace(/^(?:jouer|jeu|play)\s+(?:à |a |au )?/i, ''), ctx)?.typicalMinutes ?? 0, 150) || 60)

const EXAMPLE = 'Dis-moi ce que tu veux faire et à quelle heure. Par exemple : « planning de la soirée : manger à 20 h, film à 21 h ».'

export function readEvening(raw: string, ctx: AskContext): Understood | null {
  const without = raw.replace(/[\s.!?]+$/, '').replace(/\s+(?:stp|svp|please|merci)$/i, '')
  const named = /^\s*(?:planning|planing|programme|schedule|plan)\s/i.test(without)
  const asked = named ? without.trim() : start.test(without) ? without.replace(start, '') : null
  const said = asked === null ? null : evening.exec(asked)
  if (!said) return null
  let rest = asked!.slice(said[0].length)
  const today = ctx.today ?? new Date()
  let day = 0
  if (/demain|tomorrow/i.test(said[0]) || /^(?:de |pour |for )?(?:demain|tomorrow)(?:\s+(?:soir|evening|night))?(?!\p{L})/iu.test(rest)) {
    day = 1
    rest = rest.replace(/^(?:de |pour |for )?(?:demain|tomorrow)(?:\s+(?:soir|evening|night))?\s*/i, '')
  }
  rest = rest.replace(/^(?:de |pour |for )?(?:ce soir|tonight)\s*/i, '')
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + day - (today.getHours() < 5 && !day ? 1 : 0))

  // « de 20 h à minuit », « jusqu'à 23 h »
  let from: number | null = null
  let until: number | null = null
  const bounds = (re: RegExp, set: (v: number | null) => void) => { const m = re.exec(rest); if (m) { set(spoken(m[1])); rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`.trim() } }
  if (!rest.includes(':') || /^\s*(?:de|from|entre|between|jusqu|until|à partir|dès)/i.test(rest)) {
    const both = new RegExp(String.raw`^\s*(?:de|from|entre|between)\s+(${hour})\s+(?:à|a|to|et|and)\s+(${hour})(?!\p{L})`, 'iu').exec(rest)
    if (both) {
      from = spoken(`à ${both[1]}`)
      until = spoken(`à ${both[2]}`)
      rest = rest.slice(both[0].length)
    } else {
      bounds(new RegExp(String.raw`(?<!\p{L})(?:à partir de|dès|from|starting at)\s+(${hour})(?!\p{L})`, 'iu'), (v) => { from = v })
      bounds(new RegExp(String.raw`(?<!\p{L})(?:jusqu['’]?\s*(?:à|a)?|until|till)\s*(${hour})(?!\p{L})`, 'iu'), (v) => { until = v })
    }
  }

  const now = today.getHours() * 60 + today.getMinutes() + (today.getHours() < 5 ? 24 * 60 : 0)
  const begin = from ?? (day || now < 19 * 60 ? 20 * 60 : Math.ceil((now + 5) / 15) * 15)
  const end = Math.max(until ?? Math.max(23 * 60 + 30, begin + 120), begin + 30)
  const noLive = /(?<!\p{L})(?:sans|pas de|no|without)\s+(?:le |mon |a |my )?(?:live|stream)(?!\p{L})/iu
  const quiet = noLive.test(rest)
  rest = rest.replace(noLive, ' ').replace(/^[\s:,]+|[\s,]+$/g, '').replace(/^(?:avec|with|et|and)\s+/i, '').trim()

  const steps: Step[] = []
  if (rest) {
    // Ce qu'elle a dit, dans son ordre. Sans heure, chaque chose suit la précédente.
    let at = begin
    for (const part of rest.split(/\s*[,;\n]\s*(?:(?:et|puis|and|then)\s+)*|\s+(?:puis|ensuite|then)\s+|\s+(?:et|and)\s+/i).map((p) => p.trim()).filter(Boolean)) {
      const time = spoken(part)
      const text = part.replace(new RegExp(String.raw`(?:^|\s+)(?:à|a|vers|at|around|dès)?\s*${hour}(?=\s|$)\s*:?\s*`, 'iu'), (m) => (/\d\s*(?:h|:|am|pm)|(?:à|at|vers|around)\s*\d|minuit|midnight/i.test(m) ? ' ' : m)).replace(/^(?:(?:un|une|du|de la|a|some)\s+)/i, '').trim()
      if (!tokenize(text).length || text.length > 80 || ['pas', 'not', 'sauf', 'except'].includes(tokenize(text)[0])) return { asks: [], note: EXAMPLE }
      if (time !== null) at = time
      steps.push({ at: clock(at), text: upper(text) })
      at += lengthOf(text, ctx)
    }
  } else {
    const live = quiet ? undefined : (ctx.twitch?.plans ?? []).map((p) => ({ ...p, when: new Date(p.start) })).filter((p) => p.when.toDateString() === date.toDateString() && (day || p.when > today)).sort((a, b) => +a.when - +b.when)[0]
    const liveAt = live ? live.when.getHours() * 60 + live.when.getMinutes() : null
    let at = liveAt !== null ? Math.min(begin, liveAt - 30) : begin
    if (day === 0) at = Math.max(at, Math.min(now, liveAt ?? now))
    const free = (liveAt !== null ? liveAt - 30 : end) - at
    const picks = suggest(ctx.games.filter((g) => g.installed), ctx.goals ?? [], Math.min(Math.max(free, 30), 120), today)
    const play = (i: number) => {
      const { game } = picks[i]
      const goal = ctx.goals?.find((g) => g.appId === game.appId && !g.done)
      steps.push({ at: clock(at), text: goal ? `${game.name} : ${goal.title}` : game.name })
    }
    if (live && liveAt !== null) {
      if (free >= 45 && picks.length) play(0)
      steps.push({ at: clock(Math.max(liveAt - 30, at)), text: 'Préparer mon live' }, { at: clock(liveAt), text: `Live : ${live.title}` }, { at: clock(liveAt + live.durationMinutes), text: 'Regarder les clips proposés' })
    } else {
      if (!picks.length) return { asks: [], note: EXAMPLE }
      play(0)
      const first = Math.min(Math.max(picks[0].game.typicalMinutes || 60, 45), 120)
      if (picks.length > 1 && at + first + 15 + 30 <= end) {
        at = Math.ceil((at + first) / 15) * 15
        steps.push({ at: clock(at), text: 'Pause' })
        at += 15
        play(1)
      }
      steps.push({ at: clock(end), text: 'Fin de la soirée' })
    }
  }
  const title = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
  return { asks: [{
    id: 'ask-evening', title: day ? 'Ton planning de demain soir' : 'Ton planning de la soirée', sub: steps.map((s) => s.text).slice(0, 3).join(' · '), icon: 'grid', job: { kind: 'evening', date: title, day: date, steps },
    confirm: { steps: [], close: [], button: 'Garder ce planning' },
  }] }
}

/** L'heure exacte d'une étape : 00:30 tombe le lendemain. */
export function momentOf(day: Date, at: string): Date {
  const minutes = minutesOf(at)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60)
}

/** Les étapes déjà écrites dans le pense-bête pour ce soir-là */
export const writtenSteps = (note: string, heading: string): Step[] =>
  (note.split(/\n{2,}/).find((p) => p.split('\n')[0] === heading) ?? '').split('\n').slice(1).map((l) => ({ at: l.slice(0, 5), text: l.slice(7) }))

/** Le pense-bête avec ce planning ; celui du même soir est remplacé. */
export function writeEvening(note: string, heading: string, steps: Step[]): string {
  const block = [heading, ...inOrder(steps).map((s) => `${s.at}  ${s.text.trim()}`)].join('\n')
  const parts = note.trim() ? note.trimEnd().split(/\n{2,}/) : []
  const same = parts.findIndex((p) => p.split('\n')[0] === heading)
  if (same >= 0) parts[same] = block
  else parts.push(block)
  return parts.join('\n\n')
}
