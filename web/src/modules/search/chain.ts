// Plusieurs demandes dans une phrase : « ferme Discord, coupe mon micro et prépare mon live ». Chaque
// morceau est lu par les mêmes règles qu'une demande seule (asks.ts), puis tout est montré sur une carte.
//
// Règles à garder :
//  - rien n'est laissé de côté sans le dire (`missed`) ;
//  - ce qui éteint, redémarre ou touche au direct passe en dernier, et une seule fois ;
//  - un titre sans guillemets va jusqu'au bout de la phrase : on n'y cherche pas d'autre demande.
import type { Ask, AskContext, Understood } from './asks'
import { hideQuotes, quoted, readLive } from './liveDetails'
import { startsEvening } from './evening'
import { tokenize } from './match'
import { isReminder, readReminder } from './reminders'
import { readWeb, startsSearch, startsTuto } from './web'

type Read = (raw: string, ctx: AskContext) => Understood

const verbs = new Set(tokenize(`ouvre ouvrir lance lancer demarre demarrer ferme fermer quitte quitter coupe couper arrete arreter stoppe baisse baisser monte monter augmente diminue
  mets mettre passe passer affiche montre change changer prepare preparer range ranger rouvre rouvrir vide vider nettoie nettoyer redemarre redemarrer eteins eteindre note noter
  compresse convertis fusionne sauvegarde remets reactive ajoute retire enleve joue allume verifie
  cache masque agrandis reduis supprime efface annule cree renomme bloque debloque enregistre garde active desactive personnalise teste envoie telecharge prevois planifie deplace capture
  cherche chercher recherche fais fait search find
  hide show make turn set switch add remove delete create rename block unblock record keep save test send download plan schedule undo put move enable disable rappelle previens remind`))
/** Ne laissent rien faire après elles. */
const last = ['restart', 'shutdown', 'live-start', 'live-stop']
const between = /\s*[,;]\s*(?:(?:et|puis|ensuite|and|then|après|also)\s+)*|\s+(?:(?:et|puis|ensuite|and|then|après|also)\s+)+/giu
const field = /^\s*\S+\s+(?:(?:la|le|les|mon|ma|mes|my|the|a|as|en|une?)\s+|l['’])*(?:titre|title|desc|cat[ée]gor|sc[èe]ne)/i
/** Une note va jusqu'au bout : « note que je dois appeler Léa et envoyer le mail » */
const memo = /^\s*(?:note|retiens|rappelle|souviens|remember|remind|write down)(?!\p{L})|(?<!\p{L})(?:objectif|goal)(?!\p{L})/iu
const idea = /(?<!\p{L})(?:id[ée]e|idea)/iu

/** Un rappel va jusqu'au bout, lui aussi : « rappelle-moi à 20 h de fermer Chrome et lancer OBS ». Sauf si un ordre suit : « … et ferme Chrome ». */
const goesOn = (now: string, next: string) => isReminder(now) && !(/rappel|pr[ée]vien|averti/i.test(now) && readReminder(now, new Date()) && !/(?:er|ir|dre)$/.test(tokenize(next)[0]))

/** Coupe là où une autre demande commence, reconnue à son verbe. */
export function split(raw: string, toFrench: (s: string) => string = (s) => s): string[] {
  // « ouvre Brave et cherche des crêpes » : une seule recherche.
  if (/^\s*\S+/.test(raw) && !startsSearch.test(raw) && readWeb(raw)?.asks.length) return [raw.trim()]
  const masked = hideQuotes(raw)
  const parts: string[] = []
  let start = 0
  for (const m of masked.matchAll(between)) {
    const at = m.index + m[0].length
    const now = raw.slice(start, m.index)
    const next = masked.slice(at)
    if (!now.trim() || !(verbs.has(tokenize(next)[0]) || verbs.has(tokenize(toFrench(next))[0]))) continue
    // « cherche comment ouvrir et fermer un volet sur Brave » : la recherche n'est pas finie.
    if (startsSearch.test(now) && !readWeb(now) && readWeb(raw.slice(start))) continue
    if (startsTuto(now) || startsEvening(now)) break
    const live = readLive(now, true)
    const open = (text?: string) => !!text && ![...now.matchAll(quoted)].some((q) => q[0].includes(text))
    if (idea.test(hideQuotes(now)) || (isReminder(now) ? goesOn(now, next) : memo.test(now)) || open(live?.details.title) || open(live?.details.description)) break
    // « prépare mon live, mets le titre X » : la même préparation.
    if (live?.prepare && field.test(masked.slice(at))) continue
    parts.push(now)
    start = at
  }
  return [...parts, raw.slice(start)].map((p) => p.trim()).filter(Boolean)
}

export function chain(raw: string, ctx: AskContext, read: Read, toFrench?: (s: string) => string): Understood {
  const t = tokenize(raw)
  if (/https?:/i.test(raw) || t.some((w) => ['sauf', 'excepte', 'except', 'but', 'unless'].includes(w))) return read(raw, ctx)
  // « … et lance-le » : la carte dit déjà que le live se lance quand on veut.
  const parts = split(raw, toFrench).filter((p, i) => !i || !/^(?:lance|démarre|start|launch)[- ](?:le|la|it)$/i.test(p))
  if (parts.length < 2) return read(parts[0] ?? raw, ctx)
  // Une négation ou une question quelque part : on relit la phrase entière, avec ses garde-fous.
  if (parts.some((p) => /(?<!\p{L})(?:ne|n['’]|pas|jamais|comment|pourquoi|not|never|how|why|\w+n['’]t)(?!\p{L})/iu.test(hideQuotes(p)) && !readLive(p) && !readWeb(p) && !startsTuto(p))) return read(raw, ctx)

  const each = parts.map((part) => ({ part, ...read(part, ctx) }))
  const isApps = (e: Understood) => e.asks[0]?.job.kind === 'apps'
  if (each.every(isApps)) return read(raw, ctx)
  const allApps = each.filter(isApps).map((e) => e.part)
  const asks: Ask[] = []
  const missed: string[] = []
  let final: Ask | null = null
  let appsDone = false
  for (const e of each) {
    let ask = e.asks[0]
    if (!ask) { missed.push(e.note ?? `Pas compris : « ${e.part} ».`); continue }
    if (ask.job.kind === 'show') { missed.push(`« ${e.part} » : redemande-le-moi après, ça se fait avec toi.`); continue }
    if (isApps(e)) {
      if (appsDone) continue
      appsDone = true
      ask = read(allApps.join(', '), ctx).asks[0] ?? ask
    }
    if (last.includes(ask.job.kind)) {
      if (final) missed.push(`« ${e.part} » : redemande-le-moi après.`)
      else final = ask
      continue
    }
    if (!asks.some((a) => a.id === ask.id && a.title === ask.title)) asks.push(ask)
  }
  if (final) asks.push(final)
  if (!asks.length || (asks.length === 1 && !missed.length)) return read(raw, ctx)
  return {
    asks: [{
      id: 'ask-chain', title: asks.length > 1 ? `Faire ces ${asks.length} choses` : asks[0].title, sub: asks.map((a) => a.title).join(' · '), icon: 'bolt',
      job: { kind: 'chain', asks, missed },
      // Que de l'affichage : rien à perdre, et « remets comme avant » revient en arrière.
      ...(!missed.length && asks.every((a) => a.job.kind === 'look') ? {} : { confirm: { steps: [], close: [], button: 'Tout faire', danger: asks.some((a) => a.confirm?.danger) } }),
    }],
  }
}
