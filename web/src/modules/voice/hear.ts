// Ce que Hune fait d'une phrase dite : répondre à la carte qui attend un oui, sinon la lire comme si
// on l'avait écrite.
import { isBusy, now, quote, say, tell } from '../assistant/conversation'
import { inPanel } from './place'
import { fixSpoken, yesNo } from './spoken'

const MAX_WAIT_MS = 10_000

/** Le bouton de la dernière carte qui attend une réponse (AskConfirm, accord pour l'IA). */
const button = (answer: 'yes' | 'no') => [...document.querySelectorAll<HTMLButtonElement>(`[data-voice-answers] [data-answer="${answer}"]`)].at(-1)

export async function hear(text: string) {
  // Hune finit d'abord ce qu'il est en train de faire.
  for (const start = Date.now(); isBusy(now()) && Date.now() - start < MAX_WAIT_MS;) await new Promise((r) => setTimeout(r, 200))
  const answer = yesNo(text)
  if (answer === null) return tell(fixSpoken(text))
  const target = button(answer ? 'yes' : 'no')
  if (!target) {
    quote(text)
    return say('Rien n’attend ta réponse. Dis-moi ce que tu veux faire.')
  }
  // Ce qui ne se rattrape pas demande une main : un mot mal entendu ne doit pas éteindre le PC.
  if (answer && target.dataset.byHand !== undefined) {
    return say(inPanel() ? 'Ça ne se rattrape pas, alors je ne le fais pas à la voix. Demande-le-moi depuis la page Assistant.' : 'Ça ne se rattrape pas : clique toi-même sur le bouton pour confirmer.')
  }
  if (target.disabled) return say('Il manque quelque chose sur la carte. Regarde-la, puis réessaie.')
  target.click()
}
