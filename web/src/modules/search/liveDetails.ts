// Lire une longue demande de live : « prépare mon live sur Elden Ring avec mes scènes favorites, le titre
// On finit Malenia et la description Soirée tranquille ». Les deux langues sont lues ici, sur la phrase
// d'origine : un titre ne doit jamais passer par la traduction d'english.ts.
//
// Un titre peut contenir n'importe quel mot. Entre guillemets, il est pris tel quel ; sans guillemets, il
// va jusqu'à la partie suivante, annoncée par une virgule ou « et la description… ». La carte montre
// toujours ce qui a été compris, à corriger avant d'accepter.
import { tokenize } from './match'

export interface LiveDetails {
  title?: string
  description?: string
  /** Vide : garder celle d'aujourd'hui, sans deviner */
  category?: string
  /** Ce que disait la phrase, sans titre : « prépare mon live warthunder » */
  hint?: string
  /** Nom de scène cité, à chercher parmi celles d'OBS */
  scene?: string
  /** Commencer par ses scènes favorites */
  favorites?: boolean
  /** Il veut des idées de scènes */
  suggest?: boolean
}

export interface LiveRequest {
  details: LiveDetails
  /** « prépare mon live », « je vais streamer » */
  prepare: boolean
  /** Il veut changer quelque chose, sans tout préparer */
  change: boolean
  /** La phrase sans ce qui a été compris */
  rest: string
}

type Field = 'title' | 'description' | 'category' | 'scene'

const det = String.raw`(?:(?:la|le|les|l['’]|une?|des|mes|ma|mon|the|my|a|an|comme|en|as|pour|for)\s*)`
const glued = new RegExp(String.raw`(?:^|[,;.\n]|(?:^|\s)(?:et|avec|puis|plus|and|with|then|plus))\s*(?:(?:aussi|also|je veux|i want|mets|set)\s+)?${det}*$`, 'iu')
const marks: [Field, string][] = [
  ['title', String.raw`titres?|title|titled|intitulé`],
  ['description', String.raw`d[ée]sc(?!en)\p{L}*`],
  ['category', String.raw`cat[ée]gor\p{L}*|(?:je|on) (?:joue|stream) (?:à|a|au|aux|sur)|(?:i['’]?m |i am )?playing|jeu(?=\s*[:=])|game(?=\s*[:=])|(?<=(?:live|stream|lives|streams)(?: twitch)? )(?:sur|on)(?!\s+(?:twitch|obs|hune|mon|ma|la|my|the)(?!\p{L}))`],
  ['scene', String.raw`(?:propose|propos|sugg[èe]re|conseille|suggest|recommend|cr[ée]e|create)\p{L}*(?:[- ](?:moi|me))?\s+(?:(?:des|les|mes|some|a few|my|new|nouvelles)\s+)*sc[èe]nes?|(?:(?:commence|commencer|commençant|démarre|démarrer|start|starting|begin)\s+(?:sur|par|avec|on|with)\s+)?(?:la |ma |mes |les |the |my )?(?:favou?rite |usual )?sc[èe]nes?|(?:commence|commencer|commençant|démarre|démarrer|starting|begin)\s+(?:sur|par|on)`],
]
const mark = new RegExp(marks.map(([f, w]) => String.raw`(?<![\p{L}\p{N}])(?<${f}>${w})(?![\p{L}\p{N}])`).join('|'), 'giu')

export const quoted = /«[^»]*»|“[^”]*”|"[^"]*"/g
/** Même longueur, sans ce qui est entre guillemets : on y cherche des mots sans se tromper. */
export const hideQuotes = (s: string) => s.replace(quoted, (q) => q[0] + '·'.repeat(q.length - 2) + q[q.length - 1])

// « le titre de mon live est… », mais « le titre live warthunder » garde son « live ».
const link = /^\s*(?:(?:(?:de|du|pour|à|of|for|on)\s+(?:(?:mon|le|my|the)\s+)?|(?:mon|le|my|the)\s+)(?:live|stream)(?:\s+twitch)?(?=\s)|(?:live|stream)(?=\s*[:=]))?\s*(?:(?:est|sera|soit|c['’]est|is|will be|should be|comme|as)(?=[\s«"“])|[:=])?\s*/iu
const tail = /(?:\s+(?:stp|svp|s['’]il te pla[iî]t|please|merci|thanks)|\s+(?:à|a|pour|sur|de|dans|for|on|to) (?:mon|le|my|the) (?:live|stream)(?: twitch)?|[\s,;:]+|\s+(?:et|avec|puis|and|with|then))$/iu
const clean = (s: string) => {
  let out = s.trim()
  for (let next = out.replace(tail, ''); next !== out; next = out.replace(tail, '')) out = next
  return out
}

const talk = /^(?:discussion|blabla|discuter|papoter|just chatting|chatting|talking)$/i

export const PREPARE = /(?<!\p{L})(?:pr[ée]pare[rsz]?|pr[êe]te?|streamer|(?:get|set up|prep)(?!\p{L})|ready)(?!\p{L})/iu
const LIVE = /(?<!\p{L})(?:lives?|streams?|streamer|twitch|direct)(?!\p{L})/iu
const CHANGE = /(?<!\p{L})(?:veux|voudrais|aimerais|mets|mettre|met|change|changer|modifie|modifier|want|set|update|put|ajoute|add)(?!\p{L})/iu

/** @param more la suite d'une préparation déjà affichée : « titre : X » suffit, sans parler de live */
export function readLive(raw: string, more = false): LiveRequest | null {
  const text = raw.replace(/(?:n['’]?oublie pas|don['’]?t forget)/gi, (m) => ' '.repeat(m.length))
  const masked = hideQuotes(text)
  const found: { field: Field; cut: number; from: number }[] = []
  let free = false // un titre ou une description sans guillemets est en cours
  for (const m of masked.matchAll(mark)) {
    const field = marks.find(([f]) => m.groups?.[f])![0]
    const before = masked.slice(0, m.index)
    const glue = glued.exec(before)
    if (free && !glue) continue
    const last = found[found.length - 1]
    if (last && m.index < last.from) continue
    const from = m.index + m[0].length
    found.push({ field, cut: glue ? glue.index : m.index, from })
    const after = text.slice(from).replace(link, '')
    free = (field === 'title' || field === 'description') && !/^[«"“]/.test(after)
  }

  const details: LiveDetails = {}
  let rest = found.length ? text.slice(0, found[0].cut) : text
  found.forEach(({ field, from }, i) => {
    const end = found[i + 1]?.cut ?? text.length
    let value = text.slice(from, Math.max(from, end)).replace(link, '')
    const lead = text.slice(i ? found[i - 1].from : 0, from)
    const inQuotes = new RegExp(`^(?:${quoted.source})`).exec(value)
    if (inQuotes) {
      rest += ` ${value.slice(inQuotes[0].length)}`
      value = inQuotes[0].slice(1, -1).trim()
    } else {
      // « change le titre en X » : le mot « en » n'est pas dans le titre.
      if (CHANGE.test(rest)) value = value.replace(/^(?:en|to|par)\s+/i, '')
      if (field === 'category') {
        const stop = /[,;.\n]|\s(?:avec|with|et|and|puis|then)\s/i.exec(value)
        if (stop) { rest += ` ${value.slice(stop.index)}`; value = value.slice(0, stop.index) }
      }
      value = clean(value)
    }
    if (field === 'scene') {
      if (/favori|favou?rite|pr[ée]f[ée]r|habituel|usual/i.test(value) || /(?:favou?rite|usual)\s+scenes?$/i.test(lead)) details.favorites = true
      else if (/propos|sugg|conseil|recommend|id[ée]es?|ideas?|cr[ée]e/i.test(lead) || /propos|sugg/i.test(value)) details.suggest = true
      else if (value) details.scene = [details.scene, value].filter(Boolean).join(', ')
      return
    }
    if (!value) return
    if (field === 'category') details.category = talk.test(value) ? 'Just Chatting' : value.slice(0, 100)
    else if (field === 'title') details.title = value.slice(0, 140)
    else details.description = value.slice(0, 500)
  })

  const said = hideQuotes(rest)
  const t = tokenize(said)
  const prepare = PREPARE.test(said) && LIVE.test(said)
  const any = Object.keys(details).length > 0
  if (!any && !prepare) return null
  // Dans le doute (négation, « sauf », question, ou autre chose qu'un live), on ne propose rien.
  if (t.some((w) => ['pas', 'jamais', 'sauf', 'sans', 'not', 'never', 'except', 'without', 'dont', 'won', 'don', 'didn', 'doesn'].includes(w))) return null
  if (['comment', 'pourquoi', 'quand', 'quel', 'quelle', 'quels', 'quelles', 'est', 'c', 'how', 'why', 'when', 'what', 'which', 'is'].includes(t[0])) return null
  if (t.some((w) => /^(videos?|youtube|tiktok|clips?|idees?|ideas?|prevoir|planifier|programmer|planning|schedule|plan|anciens?|old|revoir|annonce[rs]?|announce\w*|notifications?|telephone|phone|petit|chat|deck|micro|mic|sons?|sounds?)$/.test(w))) return null
  // Sans « live » dans la phrase, un titre et une description peuvent être ceux d'une vidéo.
  const whole = hideQuotes(raw)
  const about = more || LIVE.test(whole) || (!!details.title && (!!details.description || !!details.category) && !/vid[ée]o|youtube|tiktok|clip/i.test(whole))
  if (!prepare && (!about || whole.trim().endsWith('?'))) return null
  return { details, prepare, change: CHANGE.test(whole), rest: said }
}
