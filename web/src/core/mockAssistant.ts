// L'IA de la démo : une vraie réponse à la question d'exemple, et sinon une phrase qui dit que c'est une démo.
import { choices } from '../modules/search/aiAsk'
import { staticCommands } from '../modules/search/commands'
import type { ChatTurn } from './types'

/** Place, dans la liste envoyée à l'IA, d'un endroit de Hune */
const place = (id: string) => choices.length - staticCommands.length + staticCommands.findIndex((c) => c.id === id)

export async function demoChat(turns: ChatTurn[]): Promise<{ text: string; picks: number[] }> {
  await new Promise((done) => setTimeout(done, 2200))
  if (/fps|saccad|stutter/i.test(turns[turns.length - 1].text)) {
    return {
      text: `Les FPS, c’est le nombre d’images que ton PC affiche chaque seconde. Plus il y en a, plus le jeu est fluide.

- **60** : confortable pour presque tous les jeux.
- **120 et plus** : utile dans les jeux rapides, si ton écran suit.
- **Moins de 30** : ça saccade. Baisse d’abord les ombres et la résolution.

Hune peut noter tes FPS pendant que tu joues.`,
      picks: [place('sessions')],
    }
  }
  return { text: 'Ici, c’est la démo : je n’ai pas d’IA pour te répondre. Dans l’application, elle répond à toutes tes questions, et je m’occupe du reste.', picks: [] }
}
