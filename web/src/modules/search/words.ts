// Lire une phrase mot à mot, sans IA : outils partagés par toutes les demandes (asks.ts, looks.ts, deeds.ts).
import { filler, tokenize, typos } from './match'

export const words = (s: string) => new Set(tokenize(s))

/** Les mêmes lettres dans le désordre : « couelru » */
const mixed = (w: string) => [...w].sort().join('')

/** Le mot tapé, à une faute près s'il est assez long. La première lettre est la bonne : « blague » n'est pas « lague ». */
export const same = (typed: string, word: string) => typed === word || (typed.length >= 5 && word.length >= 5 && typed[0] === word[0] && (typos(typed, word) <= 1 || mixed(typed) === mixed(word)))
export const has = (tokens: string[], set: Set<string>) => tokens.some((t) => set.has(t) || [...set].some((w) => same(t, w)))
export const any = (tokens: string[], ...list: string[]) => has(tokens, new Set(list))

/** Celui dont le nom contient tous les mots tapés. Le nom exact d'abord, puis le plus court. */
export function named<T>(typed: string[], items: readonly T[], nameOf: (item: T) => string): T | null {
  if (!typed.length) return null
  let best: { item: T; score: number } | null = null
  for (const item of items) {
    const name = tokenize(nameOf(item))
    let score = -name.length / 100
    for (const t of typed) {
      const s = Math.max(...name.map((w) => (w === t ? 3 : w.startsWith(t) && t.length >= 3 ? 2 : same(t, w) ? 1 : 0)), 0)
      if (!s) { score = -1; break }
      score += s
    }
    if (score > 0 && (!best || score > best.score)) best = { item, score }
  }
  return best?.item ?? null
}

export const list = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

// Politesse et petits mots des deux langues : ils ne changent rien à la demande.
const polite = new Set([...filler, ...words(`te plait aimerais aimerai voudrai pourrais peux possible moi nous donc alors ok hey salut bonjour maintenant direct directement
  plutot aussi encore juste genre sorte truc chose besoin envie fasse sois soit jolie joli beau belle ici ses son sa leur partir jusqu
  would should let lets us now just also really kind sort thing be have has at by as so there here into from all everything`)])

/**
 * Une phrase que l'on mange morceau par morceau. `only()` dit s'il ne reste que de la politesse : une
 * demande n'est comprise que si CHAQUE mot l'est (« mets un fond bleu à ma vidéo » n'est pas pour Hune).
 */
export interface Said {
  raw: string
  /** Mots pas encore compris */
  rest: string[]
  /** Mange tous les mots de la liste, et rend le premier trouvé ('' : aucun) */
  eat: (set: Set<string>) => string
  /** Mange un morceau reconnu dans les mots restants, sans accents ni ponctuation */
  take: (re: RegExp) => RegExpExecArray | null
  only: () => boolean
}

export function said(raw: string): Said {
  const s: Said = {
    raw,
    rest: tokenize(raw),
    eat(set) {
      const found = s.rest.filter((t) => set.has(t))
      const near = found.length ? found : s.rest.filter((t) => t.length >= 5 && !polite.has(t) && [...set].some((w) => same(t, w)))
      if (near.length) s.rest = s.rest.filter((t) => !near.includes(t))
      return near[0] ?? ''
    },
    take(re) {
      const text = s.rest.join(' ')
      const m = re.exec(text)
      if (m) s.rest = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.split(' ').filter(Boolean)
      return m
    },
    only: () => s.rest.every((t) => polite.has(t)),
  }
  return s
}

// Ce qui se retrouve partout : allumer, éteindre, plus grand, plus petit.
export const ON = words(`mets mettre met mettez active activer affiche afficher montre montrer remets remettre remet allume allumer ajoute ajouter veux jveux jveu jvoudrais rends rendre passe passer choisis choisir utilise utiliser fais faire change changer
  set put turn make use show add enable display switch change want give on back activate`)
export const OFF = words(`enleve enlever retire retirer cache cacher masque masquer coupe couper desactive desactiver supprime supprimer vire virer arrete arreter eteins eteindre stoppe
  hide remove disable off stop delete deactivate`)
export const BIGGER = words('agrandis agrandir grossis grossir augmente augmenter grand grande grands grandes gros grosse grosses elargis elargir larges bigger larger big enlarge increase wider grow')
export const SMALLER = words('reduis reduire diminue diminuer petit petite petits petites retrecis retrecir small smaller decrease reduce shrink narrower')

/** Une négation, une question ou une exception : on ne fait rien. « tu peux… ? » reste une demande. */
export function forbids(raw: string): boolean {
  // Un texte entre guillemets est dicté : « Je ne suis pas là » n'interdit rien.
  const text = ` ${tokenize(raw.replace(/[«"“].*?[»"”]/g, ' ').replace(/n['’]t\b/gi, ' not')).join(' ')} `.replace(/^ (?:est ce que )?(?:tu|on|vous) (?:peux|peut|pouvez|pourrais|pourrait|pourriez) /, ' ').replace(/ s il (?:te|vous) plait /, ' ').replace(/ si (?:possible|tu peux) /, ' ')
  return / (?:pas|jamais|aucun|sauf|excepte|si|comment|pourquoi|combien|quel|quelle|quels|quelles|est ce|qu est|c est quoi|not|never|dont|cant|wont|except|unless|if|how|why|what|which|who|should) /.test(text)
    || / (?:ne|n) .*\bplus /.test(text)
}

/** « à 30 », « 30 % », « à fond » */
export function level(raw: string): number | null {
  if (/(?<!\p{L})(?:à fond|a fond|au max(?:imum)?|to the max|all the way up)(?!\p{L})/iu.test(raw)) return 100
  const m = /(?:^|\s)(?:[àa]|to|at)\s+(\d{1,3})(?=\s*%|\s|$)|(\d{1,3})\s*%/i.exec(raw)
  const n = m ? Number(m[1] ?? m[2]) : NaN
  return n <= 100 ? n : null
}

/** Celle des scènes que la phrase nomme en entier ; la première citée. */
export function sceneIn(text: string, names: string[]): string {
  const t = tokenize(text)
  return [...new Set(names)]
    .map((name) => ({ name, key: tokenize(name).filter((w) => !filler.has(w)) }))
    .filter((s) => s.key.length > 0 && s.key.every((w) => t.some((x) => same(x, w))))
    .sort((a, b) => t.findIndex((x) => same(x, a.key[0])) - t.findIndex((x) => same(x, b.key[0])) || b.key.length - a.key.length)[0]?.name ?? ''
}

/** « ne lance plus Hune avec Windows » demande bien quelque chose : arrêter. */
export const noMore = (raw: string) => raw
  .replace(/^\s*n(?:e\s+|['’]\s*)(?:m['’]\s*|me\s+)?(lance|d[ée]marre|ouvre|envoie|affiche|montre)\s+plus\s+/i, String.raw`arrête $1 `)
  .replace(/^\s*(?:don['’]?t|stop)\s+(start|launch|open|send|show)(?:ing)?\s+(.+?)\s+(?:any ?more|any longer)\s*$/i, String.raw`stop $1 $2`)

const TOO: [RegExp, string][] = [
  [/petite?s?|small|tiny/, String.raw`plus grand`], [/grande?s?|gros(?:se)?s?|big|large/, String.raw`plus petit`], [/sombres?|fonc[ée]e?s?|dark/, String.raw`plus sombre→clair`], [/claire?s?|lumineu(?:x|se)|bright|light/, String.raw`clair→sombre`],
  [/vi(?:fs?|ves?)|flashy|intenses?|vivid/, String.raw`plus discret`], [/serr[ée]e?s?|tight|dense/, String.raw`plus aéré`], [/a[ée]r[ée]e?s?|espac[ée]e?s?/, String.raw`plus serré`],
]
/** « le texte est trop petit » demande de l'agrandir, pas de le réduire. */
export function tooMuch(raw: string): string {
  const m = /^(.*?)\s*(?:(?:c['’]\s*est|est|sont|it['’]?s|is|are)\s+)?(?<!\p{L})(?:trop|too)\s+(\p{L}+)(.*)$/iu.exec(raw)
  if (!m) return raw
  const [, what, how, rest] = m
  const [, wish] = TOO.find(([re]) => new RegExp(`^(?:${re.source})$`, 'i').test(how)) ?? []
  if (!wish) return raw
  const want = wish.includes('→') ? (wish.startsWith('clair') ? 'sombre' : 'clair') : wish
  // Sans rien nommer, « c'est trop petit » parle du texte, « trop sombre » du thème.
  // « j'arrive pas à lire, c'est trop petit »
  const about = /(?<!\p{L})(?:lire|lis|voir|vois|read|see)(?!\p{L})/iu.test(what) ? '' : what.replace(/^(?:c['’]?\s*(?:est)?|ça|it['’]?s?|this|tout|everything)$/i, '').trim()
  const subject = about || (/petit|grand/.test(want) ? String.raw`le texte` : /discret/.test(want) ? String.raw`les couleurs` : want.length < 7 ? String.raw`thème` : String.raw`le menu`)
  return `${want === 'sombre' || want === 'clair' ? 'mets ' : ''}${subject} ${want}${rest}`
}

// Sites que l'on ouvre par leur nom, quand aucune appli ne porte ce nom.
export const sites: Record<string, string> = {
  youtube: 'youtube.com', netflix: 'netflix.com', twitch: 'twitch.tv', tiktok: 'tiktok.com', gmail: 'mail.google.com', google: 'google.com', instagram: 'instagram.com',
  facebook: 'facebook.com', twitter: 'x.com', reddit: 'reddit.com', wikipedia: 'fr.wikipedia.org', amazon: 'amazon.fr', github: 'github.com', chatgpt: 'chatgpt.com', deezer: 'deezer.com', whatsapp: 'web.whatsapp.com',
}
