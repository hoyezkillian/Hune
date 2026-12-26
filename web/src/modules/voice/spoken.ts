// Une phrase dite n'est pas tout à fait une phrase écrite. Le moteur finit par un point, et confond
// quelques mots qui sonnent pareil : on les remet, seulement là où l'autre sens n'existe pas.
import { tokenize } from '../search/match'

const swaps: [RegExp, string][] = [
  // « mais un fond bleu », « met Discord à 30 % »
  [/(^|[,.;] |\bet |\bpuis )(?:mais|mes|mai|met|m[’']est|mai[ts]) (?=une? |en fond|(?:le|la) (?:fond|son|thème|mode|musique|menu)\b|\S+(?: \S+)? à \d)/gi, String.raw`$1mets `],
  // « prépare mon livre »
  [/\b((?:lance|prépare|démarre|commence|arrête|termine|stoppe)[rz]?(?:[- ]moi)? (?:le|mon|un)) livre\b/gi, String.raw`$1 live`],
  // Le nom des applis, dit à la française. « Spotefell », « best Spotify »
  [/\bspot[eiy]?(?:f\w*)( fl| fail)?\b/gi, String.raw`Spotify`],
  [/^(?:best|dest|bess?e|baisses)(?= (?:Spotify|Discord|Chrome|le son|la musique|le volume))/i, String.raw`Baisse`],
  [/\bdiscorde\b/gi, String.raw`Discord`],
  [/\b(sur|avec|dans) (?:brève|bref)$/i, String.raw`$1 Brave`],
  [/\bmon P\s?C\s?RAM\b/gi, String.raw`mon PC rame`],
  [/^(?:mets-toi|nettoies?|net-toi) (?=mon PC\b)/i, String.raw`Nettoie `],
  [/^éteint (?=(?:le|mon) PC\b)/i, String.raw`Éteins `],
  [/^(?:a grandi|agrandit) (?=(?:le|la|les) )/i, String.raw`Agrandis `],
  [/\bla saine\b/gi, String.raw`la scène`],
  [/^pas (?=sur la scène\b)/i, String.raw`Passe `],
  [/^coupe le sont\b/i, String.raw`Coupe le son`],
]

export function fixSpoken(text: string): string {
  const said = text.trim().replace(/\s*(?:[.…]+|!)$/, '') // sinon le titre d'un live finirait par un point
  const swapped = swaps.reduce((t, [from, to]) => t.replace(from, to), said)
  return /^\p{Lu}/u.test(said) ? swapped.charAt(0).toUpperCase() + swapped.slice(1) : swapped
}

// Pas de « allez-y » : « annule » est parfois entendu « allez ».
const yes = /^(oui|ouais|ok|okay|d accord|vas y|go|c est bon|je confirme|confirme|fais le|yes|yeah|yep|sure|do it|go ahead|confirm)$/
const no = /^(non|nan|annul\w*|anul\w*|laisse tomber|laisse|stop|surtout pas|pas maintenant|no|nope|cancel|never ?mind|forget it)$/

/** Il ajoute parfois un petit mot à la fin d'une phrase courte : « Oui, vas-y, grec. » */
const surely = /^(?:oui|ok|d accord|yes) (?:vas y|confirme|fais le|do it|go ahead|confirm) (?!(?:pas|non|sauf|mais|sans|not|no|but|dont)\b)\S{1,6}$/

/** « Oui, vas-y » : vrai. « Annule » : faux. Tout le reste, même « oui mais pas Chrome » : null. */
export function yesNo(text: string): boolean | null {
  const said = tokenize(text).join(' ')
  if (surely.test(said)) return true
  // chaque morceau doit dire la même chose
  const parts = said.replace(/ (merci|hune|please|thanks)$/, '').replace(/^(oui|non|yes|no) (?=\S)/, '$1|').split('|')
  if (parts.every((p) => yes.test(p))) return true
  if (parts.every((p) => no.test(p))) return false
  return null
}
