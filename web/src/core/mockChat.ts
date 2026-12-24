// Chat Twitch de la démo : quelques habitués qui parlent tout seuls (rien ne vient de Twitch).
import type { ChatMessage, TwitchChat } from './types'

const people: Pick<ChatMessage, 'login' | 'name' | 'color' | 'badges'>[] = [
  { login: 'm0nkey', name: 'm0nkey', color: '#1E90FF', badges: ['moderator', 'subscriber'] },
  { login: 'lea_gg', name: 'lea_gg', color: '#FF69B4', badges: ['subscriber'] },
  { login: 'tarnished_tom', name: 'Tarnished_Tom', color: '#0000FF', badges: [] },
  { login: 'nox', name: 'Nox', color: '#9ACD32', badges: ['vip'] },
  { login: 'pixeline', name: 'Pixeline', color: '', badges: [] },
]
const lines = [
  'salut tout le monde', 'on part sur Malenia ce soir ?', 'le son est nickel', 'esquive à gauche !!', 'GG', 'mais non t’étais à un coup', 'c’est quel build ?',
  'saignement je crois', 'hahaha', 'première fois ici, sympa le live', 'attention la danse', 'allez celle-là c’est la bonne', 'il reste combien de fioles ?', 'propre',
]

let n = 0
function message(at: number): ChatMessage {
  const i = n++
  const who = people[(i * 3 + (i % 4)) % people.length]
  const notice = i % 13 === 6 ? 's’abonne' : ''
  return { ...who, id: `d${i}`, time: new Date(at).toISOString(), parts: notice ? [] : [{ text: lines[i % lines.length] }], notice, action: false, bits: 0 }
}

let chat: TwitchChat = { version: 1, channel: 'keywoz', connected: true, messages: Array.from({ length: 12 }, (_, i) => message(Date.now() - (12 - i) * 9_000)) }

export const demoChat = {
  get state() { return chat },
  /** Fait parler le chat tant qu'on le regarde ; renvoie de quoi l'arrêter. */
  play(changed: () => void) {
    const id = setInterval(() => {
      chat = { ...chat, version: chat.version + 1, messages: [...chat.messages.slice(-99), message(Date.now())] }
      changed()
    }, 2_600)
    return () => clearInterval(id)
  },
}
