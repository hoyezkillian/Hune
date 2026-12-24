// Le chat Twitch, partagé entre la carte de HUNE Studio et la mini-fenêtre : une seule lecture
// pour toute la page, seulement tant que quelqu'un l'affiche.
import { useSyncExternalStore } from 'react'
import { isLive, nextChat } from '../../core/api'
import { demoChat } from '../../core/mockChat'
import type { TwitchChat } from '../../core/types'

let chat: TwitchChat | null = isLive ? null : demoChat.state
let error = ''
let stop: (() => void) | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Demande la suite à Hune, qui répond dès qu'il y a du nouveau. */
async function follow(signal: AbortSignal) {
  while (!signal.aborted) {
    try {
      const next = await nextChat(chat?.version ?? 0, signal)
      if (signal.aborted) return
      if (next.version !== chat?.version || error) {
        chat = next
        error = ''
        notify()
      }
      await sleep(250) // un chat qui s'emballe n'est redessiné que 4 fois par seconde
    } catch (e) {
      if (signal.aborted) return
      error = e instanceof TypeError ? 'Hune ne répond plus. Est-il toujours ouvert ?' : (e as Error).message
      notify()
      await sleep(3_000)
    }
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  if (!stop) {
    if (isLive) {
      const abort = new AbortController()
      void follow(abort.signal)
      stop = () => abort.abort()
    } else stop = demoChat.play(() => { chat = demoChat.state; notify() })
  }
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) { stop?.(); stop = null }
  }
}

export function useChat() {
  return { chat: useSyncExternalStore(subscribe, () => chat), error: useSyncExternalStore(subscribe, () => error) }
}
