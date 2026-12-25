// Recherche tolérante : phrases entières (« mon pc rame »), accents oubliés, pluriels, fautes de frappe.

export interface Searchable {
  title: string
  sub: string
  words: string
  /** À correspondance égale, passe après les autres (action immédiate qu'on ne veut pas lancer par erreur) */
  discreet?: boolean
}

/** Minuscules, sans accents, découpé en mots. */
export function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
}

// Mots qui n'aident pas à choisir : ignorés, sauf si on n'a tapé que ça.
export const filler = new Set(tokenize(`je j tu il on me m mon ma mes ton ta tes un une le la les l de du des d au aux a et ou où en y
  ce c ca cette ces est sont ai as qui que qu quoi quel quelle quels quelles comment pourquoi quand si se s sur dans pour par avec sans ne n pas plus
  veux veut voudrais peux peut faut faire fais fait aller voir va vais mettre avoir etre tout toute tous trop tres bien stp svp merci
  pc ordi ordinateur hune
  the my your an of to for in with and or is are it its this that i you do does how what why when where which can could please want need make get thanks computer`))

/** Nombre de fautes entre deux mots (lettre en trop, oubliée, changée, ou deux lettres inversées). */
export function typos(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

/** Ressemblance entre un mot tapé et un mot connu, de 0 (rien) à 1 (identique), sans les fautes. */
function near(typed: string, word: string): number {
  if (typed === word) return 1
  if (word.startsWith(typed)) return 0.8
  let same = 0
  while (same < typed.length && same < word.length && typed[same] === word[same]) same++
  if (same >= 5 && same >= typed.length * 0.7) return 0.6 // même famille : sauvegarder / sauvegarde
  if (typed.length >= 4 && word.length >= 3 && typed === `${word}s`) return 0.9 // pluriel
  if (typed.length >= 5 && word.includes(typed)) return 0.4
  return 0
}

function nearWithTypos(typed: string, word: string): number {
  const allowed = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0
  if (!allowed || word.length < 3) return 0
  // on compare aussi au début du mot, pour les mots pas finis de taper
  const n = Math.min(typos(typed, word), typos(typed, word.slice(0, typed.length)))
  return n <= allowed ? 0.5 - n * 0.1 : 0
}

type Weighted = [word: string, weight: number][]

const best = (typed: string, words: Weighted, compare: typeof near) =>
  words.reduce((max, [w, weight]) => Math.max(max, compare(typed, w) * weight), 0)

/** Les éléments qui correspondent, du plus proche au plus lointain. */
export function search<T extends Searchable>(query: string, items: T[], limit = 8): T[] {
  const all = tokenize(query)
  if (all.length === 0) return []
  const useful = all.filter((t) => !filler.has(t))
  const typed = useful.length ? useful : all

  const index = items.map((item) => [
    ...tokenize(item.title).map((w) => [w, 3]),
    ...tokenize(item.words).map((w) => [w, 2]),
    ...tokenize(item.sub).map((w) => [w, 1]),
  ] as Weighted)
  // Les fautes ne sont tolérées que pour un mot inconnu partout : « live » ne doit pas trouver « lire ».
  const compare = typed.map((t) => (index.some((words) => best(t, words, near) > 0) ? near : nearWithTypos))

  const scored = items.map((item, n) => {
    const scores = typed.map((t, i) => best(t, index[n], compare[i]))
    return { item, n, hits: scores.filter(Boolean).length, score: scores.reduce((a, b) => a + b, 0) * (item.discreet ? 0.75 : 1) }
  })
  // On garde ceux qui contiennent le plus de mots tapés : tous si possible.
  const most = Math.max(...scored.map((s) => s.hits), 0)
  if (most === 0) return []
  return scored
    .filter((s) => s.hits === most)
    .sort((a, b) => b.score - a.score || a.n - b.n)
    .slice(0, limit)
    .map((s) => s.item)
}
