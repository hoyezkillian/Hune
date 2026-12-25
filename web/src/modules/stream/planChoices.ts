// Petits choix de la carte « Préparer ton live » (testés dans planChoices.test.ts).
import type { TwitchCategory } from '../../core/types'
import { tokenize } from '../search/match'
import { templates } from './scenes'

/** Une scène d'attente, à montrer avant de commencer */
const waiting = /commence|start|bientot|soon|attente|intro|debut/
const plain = (name: string) => tokenize(name).join(' ')

/** Par quelle scène commencer : l'attente si elle existe, sinon la première. */
export const firstScene = (names: string[]) => names.find((n) => waiting.test(plain(n))) ?? names[0] ?? ''

// Une scène qui fait déjà le même travail, quel que soit son nom exact.
const alike: Record<string, RegExp> = {
  soon: waiting,
  game: /jeu|game|play/,
  chat: /discussion|chat|blabla|webcam|camera/,
  pause: /pause|brb|reviens|back/,
  end: /^(la )?fin\b|\bend|merci|outro|bye/,
}

/** Les scènes toutes faites qui manquent à cet OBS */
export const missingScenes = (names: string[]) => templates.filter((t) => t.id in alike && !names.some((n) => alike[t.id].test(plain(n))))

/** La catégorie demandée dans une phrase : le nom exact, sinon le premier qui contient tous ses mots. */
export function bestCategory(wanted: string, list: TwitchCategory[]): TwitchCategory | null {
  const w = tokenize(wanted)
  const name = (c: TwitchCategory) => tokenize(c.name)
  return list.find((c) => name(c).join(' ') === w.join(' ')) ?? list.find((c) => w.every((x) => name(c).includes(x))) ?? null
}
