// « cherche une recette de crêpes sur Brave », « fais-moi un tuto pour battre Malenia sur Elden Ring » : ce
// que l'on va chercher sur Internet. Lu sur la phrase d'origine, dans les deux langues, sans IA.
//
// Règles à garder :
//  - il faut nommer où chercher (« sur Brave », « sur Internet ») : « cherche mes clips » parle de Hune ;
//  - ce que la personne cherche est pris tel quel, il peut contenir « pas » ou « comment » ;
//  - rien ne part vers une IA en ligne sans un oui, sur une carte qui dit ce qui est envoyé.
import { language } from '../../i18n'
import type { Ask, AskContext, Understood } from './asks'
import { gameIn } from './deeds'
import { tokenize } from './match'

/** Navigateurs que l'agent sait ouvrir par leur nom (launcher/named.go) */
export type Browser = 'brave' | 'chrome' | 'edge' | 'firefox' | 'opera' | 'vivaldi'
interface Engine { words: string; name: string; url: string; browser?: Browser; /** Pas de site nommé */ anywhere?: boolean }

const google = 'https://www.google.com/search?q='
const engines: Engine[] = [
  { words: String.raw`brave(?: search| browser)?`, name: 'Brave', url: 'https://search.brave.com/search?q=', browser: 'brave' },
  { words: String.raw`(?:google )?chrome`, name: 'Chrome', url: google, browser: 'chrome' },
  { words: String.raw`(?:microsoft )?edge`, name: 'Edge', url: 'https://www.bing.com/search?q=', browser: 'edge' },
  { words: String.raw`(?:mozilla )?firefox`, name: 'Firefox', url: google, browser: 'firefox' },
  { words: String.raw`opera(?: gx)?`, name: 'Opera', url: google, browser: 'opera' },
  { words: String.raw`vivaldi`, name: 'Vivaldi', url: google, browser: 'vivaldi' },
  { words: String.raw`google maps|maps`, name: 'Google Maps', url: 'https://www.google.com/maps/search/' },
  { words: String.raw`google images?`, name: 'Google Images', url: 'https://www.google.com/search?udm=2&q=' },
  { words: String.raw`google`, name: 'Google', url: google },
  { words: String.raw`bing`, name: 'Bing', url: 'https://www.bing.com/search?q=' },
  { words: String.raw`duck ?duck ?go`, name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  { words: String.raw`qwant`, name: 'Qwant', url: 'https://www.qwant.com/?q=' },
  { words: String.raw`ecosia`, name: 'Ecosia', url: 'https://www.ecosia.org/search?q=' },
  { words: String.raw`you ?tube`, name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' },
  { words: String.raw`tik ?tok`, name: 'TikTok', url: 'https://www.tiktok.com/search?q=' },
  { words: String.raw`twitch`, name: 'Twitch', url: 'https://www.twitch.tv/search?term=' },
  { words: String.raw`reddit`, name: 'Reddit', url: 'https://www.reddit.com/search/?q=' },
  { words: String.raw`wikip[ée]dia`, name: 'Wikipédia', url: language === 'en' ? 'https://en.wikipedia.org/w/index.php?search=' : 'https://fr.wikipedia.org/w/index.php?search=' },
  { words: String.raw`amazon`, name: 'Amazon', url: language === 'en' ? 'https://www.amazon.com/s?k=' : 'https://www.amazon.fr/s?k=' },
  { words: String.raw`internet|(?:le )?web|(?:le )?net|the web|the internet|ligne|line`, name: 'Internet', url: google, anywhere: true },
]
const place = String.raw`(?:le |la |the |mon |my )?(?<place>${engines.map((e) => e.words).join('|')})(?!\p{L})`
const on = String.raw`(?:sur|dans|avec|via|en|on|in|with|using)`
const verb = String.raw`(?:(?:re)?cherche[rz]?(?:[- ]moi)?|trouve[rz]?(?:[- ]moi)?|tape[rz]?|(?:fais|fait|faire|lance|lancer)(?:[- ]moi)?\s+une\s+recherche|search(?:\s+up)?(?:\s+for)?|look(?:\s+up|\s+for)|find(?:\s+me)?)`
const polite = String.raw`^\s*(?:(?:hey |ok )?hune[\s,]+)?(?:(?:est[- ]ce que )?(?:tu peux|peux[- ]tu|tu pourrais|can you|could you|please|je veux que tu|va|vas)\s+(?:me\s+)?)*`
const rules = [
  // « ouvre Brave et cherche des crêpes »
  new RegExp(String.raw`${polite}(?:ouvre|ouvrir|lance|va\s+sur|sur|open|launch|start|go\s+to|on)\s+${place}\s*(?:,\s*)?(?:(?:et|puis|pour|and|then|to)\s+)*(?:me\s+)?${verb}\s+(?<query>.+)$`, 'iu'),
  // « cherche sur Brave comment faire des crêpes »
  new RegExp(String.raw`${polite}${verb}\s+${on}\s+${place}\s*[:,]?\s*(?<query>.*)$`, 'iu'),
  // « cherche des crêpes sur Brave »
  new RegExp(String.raw`${polite}${verb}\s+(?<query>.+?)\s+${on}\s+${place}$`, 'iu'),
]
/** Un verbe de recherche dont la fin n'est pas encore là : chain.ts ne coupe pas la phrase au milieu. */
export const startsSearch = new RegExp(String.raw`${polite}${verb}\s`, 'iu')

const trim = (s: string) => s.replace(/[\s.!?]+$/, '').replace(/(?:\s+(?:stp|svp|s['’]il te pla[iî]t|please|merci|thanks))+$/i, '').trim()
const unquote = (s: string) => s.replace(/^\s*[«"“]\s*|\s*[»"”]\s*$/g, '').trim()

export function searchAsk(query: string, engine: Engine): Ask {
  const { name, url, browser, anywhere } = engine
  return {
    id: 'ask-web', title: anywhere ? `Chercher « ${query} » sur Internet` : `Chercher « ${query} » sur ${name}`, sub: browser ? `La recherche s’ouvre dans ${name}` : 'La recherche s’ouvre dans ton navigateur',
    icon: 'help', job: { kind: 'web', url: url + encodeURIComponent(query), name, query, browser },
  }
}
const engineOf = (typed: string) => engines.find((e) => new RegExp(`^(?:${e.words})$`, 'iu').test(typed))!
const youtube = engineOf('youtube')
/** La même recherche, proposée quand Hune n'a rien compris d'autre */
export const searchAnywhere = (raw: string): Ask => searchAsk(trim(raw).slice(0, 200), engineOf('internet'))

export function readWeb(raw: string): Understood | null {
  const text = trim(raw)
  for (const rule of rules) {
    const found = rule.exec(text)?.groups
    if (!found) continue
    const query = unquote(found.query)
    const words = tokenize(query)
    // « cherche pas ça sur Google », mais « cherche "pas à pas crochet" »
    if (query === found.query.trim() && ['pas', 'not', 'rien', 'nothing'].includes(words[0])) return null
    if (!words.length && query || query.length > 200) return null // que des signes, ou un texte entier
    if (!words.length || (words.length === 1 && ['ca', 'cela', 'it', 'this', 'that', 'truc'].includes(words[0]))) return { asks: [], note: 'Que veux-tu chercher ? Par exemple : « cherche une recette de crêpes sur Brave ».' }
    return { asks: [searchAsk(query, engineOf(found.place))] }
  }
  return null
}

// ── Un tuto pour un jeu ──

const tuto = /^\s*(?:(?:tu peux|peux[- ]tu|can you|could you|please)\s+)?(?:me\s+)?(?:(?:fais|fait|faire|cr[ée]e[rz]?|[ée]cris|[ée]crire|pr[ée]pare[rz]?|trouve[rz]?|cherche[rz]?|donne[rz]?|je veux|j['’]aimerais|je voudrais|il me faut|make|create|write|find|give|i want|i need)(?:[- ]moi| me)?\s+)?(?:(?:un|une|le|a|an|the)\s+)?(?:(?:petit|quick|short)\s+)?(?:tuto(?:riel)?s?|guide|tutorial|walkthrough|soluce)(?!\p{L})\s*(.*)$/iu
export const startsTuto = (raw: string) => tuto.test(raw)
const lead = /^(?:(?:pour|sur|to|on|for|about|de|d['’]|:|comment|how to|qui explique|m['’]expliquant)\s*)+/i

export function readTuto(raw: string, ctx: AskContext): Understood | null {
  const said = tuto.exec(trim(raw))?.[1]
  if (said === undefined) return null
  const rest = unquote(said)
  // « le tutoriel de Hune », « tuto pas à pas » : pas pour un jeu.
  if (/^(?:de |d['’]|sur |of |for )?(?:hune|l['’]?\s*assistant|the assistant)/i.test(rest) || /^(?:pas|not|sans)(?!\p{L})/iu.test(rest)) return null
  const example = 'Sur quoi ? Par exemple : « fais-moi un tuto pour battre Malenia sur Elden Ring ».'
  const topic = rest.replace(lead, '').trim()
  if (!topic) return { asks: [], note: example }

  // Le jeu est à la fin (« battre Malenia sur Elden Ring ») ou au début (« Elden Ring : battre Malenia »).
  let game = gameIn(topic, ctx)
  if (game) return { asks: [], note: `Que veux-tu réussir dans ${game.name} ? Par exemple : « tuto pour battre le premier boss sur ${game.name} ».` }
  let question = topic
  for (const m of topic.matchAll(/\s+(?:sur|dans|de|à|in|on|for)\s+/gi)) {
    game = gameIn(topic.slice(m.index + m[0].length), ctx)
    if (game) { question = topic.slice(0, m.index); break }
  }
  if (!game) {
    for (const m of topic.matchAll(/\s*[:,]\s*|\s+(?:pour|to)\s+/gi)) {
      game = gameIn(topic.slice(0, m.index), ctx)
      if (game) { question = topic.slice(m.index + m[0].length); break }
    }
  }
  question = question.replace(lead, '').trim().slice(0, 300)
  if (!game) return { asks: [{ ...searchAsk(`tuto ${topic}`.slice(0, 200), youtube), title: 'Chercher ce tuto sur YouTube', sub: 'Nomme un de tes jeux Steam, et je m’en occupe dans Hune' }] }
  if (!question) return { asks: [], note: example }

  const ai = ctx.ai
  const base = { id: 'ask-tuto', title: `Un tuto sur ${game.name}`, sub: `« ${question} »`, icon: 'gamepad' as const, replaces: ['research'] }
  const job = { kind: 'tuto' as const, appId: game.appId, game: game.name, question }
  if (!ai?.ready) return { asks: [{ ...base, job: { ...job, write: false } }] }
  return { asks: [{
    ...base, job: { ...job, write: true },
    confirm: {
      steps: [
        `Je cherche les meilleures vidéos et les meilleurs guides : « ${question} ».`,
        ai.to ? `Ton IA écrit le tuto. ${ai.to} reçoit ta question, le nom du jeu, ton temps de jeu, tes notes et tes objectifs sur ce jeu.` : 'L’IA de ton PC écrit le tuto. Ça peut prendre un moment.',
        'Il reste dans HUNE Gaming, avec tes autres tutos.',
      ],
      close: [], button: 'Écrire le tuto',
    },
  }] }
}
