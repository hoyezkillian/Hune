// Que faire d'une phrase écrite à l'assistant ? Dans l'ordre : agir (règles d'asks.ts), répondre avec
// ce que Hune sait du PC (facts.ts), montrer le bon endroit, et en dernier seulement passer la main à l'IA.
import { language } from '../../i18n'
import type { Ask, AskContext } from '../search/asks'
import { looksAsk } from '../search/looks'
import { suggestedIds } from '../search/commands'
import { grasp } from '../search/english'
import { filler, search, tokenize } from '../search/match'
import { searchAnywhere } from '../search/web'
import type { Entry } from '../search/useAbilities'
import { tellFact, type PcFacts } from './facts'

export type Decision =
  | { kind: 'do'; ask: Ask }
  | { kind: 'say'; text: string; entries: Entry[]; examples?: boolean; /** proposer aussi la question à l'IA */ orAi?: boolean }
  | { kind: 'ai' }

const hello = /^(salut|bonjour|bonsoir|coucou|hello|hey|hi|yo|good (morning|evening))( hune)?$/
const thanks = /^(merci|thanks|thank you|thx|top merci|super merci|parfait|nickel|genial|great|perfect)( beaucoup| hune| bien| a toi| a lot)?$/
const abilities = /^(aide|help|que (sais|peux) tu( faire)?|(tu|t) (sais|peux) faire quoi|qu est ce que tu (sais|peux) faire|quoi faire|what can you do|what do you do)( pour moi)?$/
const who = /^(qui es tu|t es qui|tu es qui|c est quoi hune|who are you|what are you|what is hune)$/
const asking = language === 'en'
  ? /^(how|why|what|who|when|where|which|is|are|do|does|can|could|should|explain|tell|write|give)\b/
  : /^(comment|pourquoi|quoi|que|qu|qui|quand|ou|quel|quelle|quels|quelles|est|c est quoi|combien|explique|ecris|raconte|donne|conseille|dis|redige|traduis)\b/

export function decide(raw: string, { entries, context, facts, aiReady }: { entries: Entry[]; context: AskContext; facts: PcFacts; aiReady: boolean }): Decision {
  const say = (text: string, ids: string[] = [], { more, ...rest }: Partial<Extract<Decision, { kind: 'say' }>> & { more?: Entry } = {}): Decision =>
    ({ kind: 'say', text, entries: [...ids.flatMap((id) => entries.find((e) => e.id === id) ?? []), ...(more ? [more] : [])], ...rest })
  const tokens = tokenize(raw)
  const text = tokens.join(' ')

  if (hello.test(text)) return say('Salut ! Dis-moi ce que tu veux faire.', [], { examples: true })
  if (thanks.test(text)) return say('Avec plaisir.')
  if (abilities.test(text)) return say('Presque tout ce que Hune sait faire : ouvrir et fermer tes applis, ranger ton PC, chercher sur Internet, t’écrire un tuto, faire le planning de ta soirée, préparer ton live, piloter OBS, changer les couleurs et les réglages, et répondre à tes questions. Par exemple :', ['assistant-tour'], { examples: true })
  if (who.test(text)) return say('Je suis Hune. La hune, c’est la plateforme en haut du mât d’un navire, d’où l’on voit tout. Ici, je veille sur ton PC et je fais ce que tu me demandes.')

  const { asks, note } = grasp(raw, context)
  if (asks.length === 1) return { kind: 'do', ask: asks[0] }
  if (asks.length) return { kind: 'say', text: 'Je peux faire plusieurs choses. Laquelle ?', entries: asks.map((ask) => ({ id: ask.id, title: ask.title, sub: ask.sub, words: '', icon: ask.icon, ask })) }
  if (note) return say(note)

  // « Quelle couleur ? » « Bleu et rose. »
  const color = tokens.length <= 4 && context.look ? looksAsk(String.raw`mets un fond ${raw}`, context.look)?.asks[0] : undefined
  if (color?.id === 'ask-look-colors' && !raw.includes('?')) return { kind: 'do', ask: color }

  const fact = tellFact(raw, facts)
  if (fact) return say(fact.text, fact.see)

  // Chaque mot utile mène quelque part dans Hune : pas besoin d'une IA pour « changer les couleurs ».
  const useful = tokens.filter((t) => !filler.has(t))
  const known = useful.length > 0 && useful.length <= 4 && useful.every((t) => search(t, entries, 1).length > 0)
  const found = search(raw, entries, 3)
  const question = asking.test(text) || raw.includes('?')
  if (known && !question && found.length) return say('Voilà où ça se passe :', found.map((e) => e.id), { orAi: aiReady })
  if (aiReady) return { kind: 'ai' }
  if (found.length) return say('Je ne peux pas le faire tout seul, mais ça peut t’aider :', found.map((e) => e.id))
  const web = searchAnywhere(raw)
  return say('Je n’ai pas compris. Essaie avec d’autres mots, ou regarde par là :', suggestedIds.slice(0, 2), { more: { id: web.id, title: web.title, sub: web.sub, words: '', icon: web.icon, ask: web } })
}
