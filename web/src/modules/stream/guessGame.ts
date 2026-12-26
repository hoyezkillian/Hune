// Deviner la catégorie Twitch d'après un titre : « live warthunder » → War Thunder. Tout se compare
// sans espaces ni accents, donc un nom collé ou coupé passe, avec une faute de frappe si le nom est long.
//
// Règles à garder :
//  - dans le doute, ne rien deviner : la catégorie actuelle vaut mieux qu'une mauvaise ;
//  - un mot de tous les jours (« control », « rust ») n'est un jeu que juste après « live », « sur »… ou seul ;
//  - rien n'est envoyé d'ici : la carte montre la catégorie, à changer d'un clic.
import { filler, tokenize, typos } from '../search/match'

const roman: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', xiv: '14', xvi: '16' }
const words = (s: string) => tokenize(s.replace(/&/g, ' and ')).map((w) => roman[w] ?? w)
const glue = (s: string) => words(s).join('')

/** Les surnoms des jeux, écrits collés */
const nicknames: Record<string, string> = Object.fromEntries(String.raw`
  lol = League of Legends
  tft = Teamfight Tactics
  gta gta5 gtarp gtaonline = Grand Theft Auto V
  gta6 = Grand Theft Auto VI
  wz warzone = Call of Duty: Warzone
  cod = Call of Duty
  cs cs2 csgo = Counter-Strike
  r6 rainbowsix = Tom Clancy's Rainbow Six Siege
  wow = World of Warcraft
  wot = World of Tanks
  dbd = Dead by Daylight
  valo = VALORANT
  bg3 = Baldur's Gate 3
  rdr2 = Red Dead Redemption 2
  ff14 ffxiv = Final Fantasy XIV Online
  pubg = PUBG: BATTLEGROUNDS
  apex = Apex Legends
  botw = The Legend of Zelda: Breath of the Wild
  totk = The Legend of Zelda: Tears of the Kingdom
  poe2 = Path of Exile 2
  ets2 = Euro Truck Simulator 2
  wt = War Thunder
`.trim().split('\n').flatMap((line) => {
  const [short, name] = line.split(' = ')
  return short.trim().split(' ').map((k) => [k, name])
}))

// Noms de jeux ou de catégories qui sont aussi des mots de tous les jours, en français ou en anglais.
const everyday = new Set(tokenize(`control rust raft inside journey limbo prey dead stray it sifu dredge fez braid grounded below abandoned unpacking
  lol wow cod cs wz wt apex music art arts retro sports sport slots poker chess politics animals irl demo demos party tennis golf football basketball hockey
  peak repo go once human content warning icarus fire water war thunder hunt dota sky skate portal hero heroes legends origins rage doom evolve anthem
  arena chill relax marathon satisfactory schedule roots void echo risk trivia bingo boxing cooking crypto dream dreams home alone together fall guys
  fortune friends ghost ghosts horror island legend lost love master night nine perfect pong quiz racing rise royale run rush secret simulation space
  special events survival survive tag team test the trials ultimate unknown up vampire war wild winter world zone`))
const invites = new Set(['live', 'stream', 'sur', 'joue', 'jouer', 'jouons', 'playing', 'play', 'plays', 'twitch'])
const refused = new Set(['pas', 'sans', 'jamais', 'apres', 'stop', 'adieu', 'no', 'not', 'without', 'after', 'quit', 'never'])
// Ce qu'on met dans un titre autour du jeu.
const around = new Set([...filler, ...invites, ...tokenize(`soiree matinee aprem journee nuit soir matin chill tranquille detente petit petite grosse gros grand premier premiere fois decouverte reprise retour suite fin
  episode ep partie parties game games jeu jeux go let lets on finit fini finir commence continue debut lance direct fr eng full run runs session ranked tryhard abonnes viewers avec potes salut
  hello evening morning tonight first time last day jour today back again we finish finishing playthrough gameplay`)])

const talk = /^(?:discussions?|blabla|papote|papotage|bavardage|chatting|talking|faq)$/

/** Les mots justes avant invitent à y lire un jeu : « live … », « sur … », « live on … », ou rien d'autre dans le titre. */
const invited = (t: string[], at: number, n: number) => {
  if (invites.has(t[at - 1]) || (t[at - 1] === 'on' && invites.has(t[at - 2])) || (t[at - 1] === 'a' && /^(?:jou|play)/.test(t[at - 2] ?? ''))) return true
  // « wow quelle soirée », « trop drôle lol » : des exclamations, pas des jeux.
  if (n === 1 && (t[at] === 'wow' || t[at] === 'lol')) return t.length === 1 || (t[at] === 'lol' && at === 0)
  return t.every((w, i) => (i >= at && i < at + n) || around.has(w))
}

const refusedAt = (t: string[], at: number) => {
  let i = at - 1
  while (['de', 'd', 'du', 'le', 'la', 'the', 'a', 'more'].includes(t[i])) i--
  return refused.has(t[i])
}

const digits = (s: string) => s.replace(/\D/g, '')
/** Une ou deux fautes, mais jamais un autre numéro : « Destiny 3 » n'est pas « Destiny 2 ». */
const close = (a: string, b: string) => b.length >= 7 && a[0] === b[0] && Math.abs(a.length - b.length) <= 2 && digits(a) === digits(b) && typos(a, b) <= (b.length >= 11 ? 2 : 1)

/**
 * Le jeu dont parle ce titre, parmi `list` (les plus regardés d'abord), ou null.
 * @param strict liste venue d'une recherche large : un mot seul ne suffit pas sans « live » ou « sur » devant
 */
export function guessGame<T extends { name: string }>(title: string, list: T[], strict = false): T | null {
  const t = words(title)
  const known = list.map((item) => ({ item, key: glue(item.name), name: words(item.name), parts: item.name.split(/:| - /).slice(1).map(glue) }))
  const byKey = (k: string) => known.find((g) => g.key === k)?.item
  for (let at = 0; at < t.length; at++) {
    if (refusedAt(t, at)) continue
    // Le plus long d'abord : « Elden Ring Nightreign » n'est pas « Elden Ring ».
    for (let n = Math.min(7, t.length - at); n > 0; n--) {
      const run = t.slice(at, at + n)
      const said = run.join('')
      const ordinary = run.every((w) => everyday.has(w) || around.has(w)) || said.length <= 2
      if ((ordinary || (strict && n === 1)) && !invited(t, at, n) && !(n > 1 && byKey(said))) continue
      if (n === 1 && around.has(said) && !everyday.has(said)) continue
      const nick = nicknames[said]
      const exact = byKey(said) ?? (nick && byKey(glue(nick)))
      if (exact) return exact
      if (ordinary) continue
      const plain = run.filter((w) => !around.has(w) && !/^\d+$/.test(w)).length
      // « euro truck », « black myth » : le début d'un nom, ou ce qui suit ses deux-points.
      const part = plain >= 2 || (plain === 1 && said.length >= 7) ? known.find((g) => g.parts.includes(said) || (plain >= 2 && run.every((w, i) => g.name[i] === w))) : undefined
      if (part) return part.item
      const typo = known.find((g) => close(said, g.key) && !everyday.has(g.key))
      if (typo) return typo.item
    }
  }
  return t.some((w, i) => (talk.test(w) || (w === 'just' && t[i + 1] === 'chatting')) && !refusedAt(t, i)) ? (byKey('justchatting') ?? null) : null
}

/** Ce qu'on cherche sur Twitch quand le jeu n'est pas parmi les plus regardés : les mots qui restent, puis moins. */
export function lookups(title: string): string[] {
  const t = tokenize(title)
  const useful = t.filter((w) => !around.has(w))
  if (!useful.length) return []
  const at = t.indexOf(useful[0])
  return [...new Set([useful.slice(0, 5).join(' '), useful.slice(0, 2).join(' '), ...(invited(t, at, 1) ? [useful[0]] : [])])].filter((q) => q.length >= 3)
}

/** Le nom complet derrière un surnom, pour le chercher sur Twitch s'il n'est pas dans la liste. */
export const nickname = (name: string) => nicknames[glue(name)] ?? name
