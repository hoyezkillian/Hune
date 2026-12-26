// L'écoute du micro, suivie en direct (agent/internal/voice). C'est l'agent qui ouvre le micro : le
// raccourci marche donc en plein jeu, sans page ouverte. Ici, on allume, on suit, et on vient
// chercher la phrase écrite.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { isLive, nextVoice, takeVoice } from '../../core/api'
import { demoVoice } from '../../core/mockVoice'
import type { VoiceState } from '../../core/types'

/** À qui va la phrase : cette page, ou le panneau par-dessus le jeu. */
export const PANEL = 'panel'
export const thisPage = `page-${Math.random().toString(36).slice(2, 12)}`

let state: VoiceState | null = isLive ? null : demoVoice.state
let stop: (() => void) | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const inFront = () => document.visibilityState === 'visible' && document.hasFocus()

/** Hune répond dès qu'il y a du nouveau. Il sait aussi si l'on regarde cette page : le raccourci lui parle alors. */
function follow(client: string) {
  let over = false
  let abort = new AbortController()
  const again = () => abort.abort() // la page passe devant ou derrière : le dire tout de suite
  window.addEventListener('focus', again)
  window.addEventListener('blur', again)
  document.addEventListener('visibilitychange', again)
  void (async () => {
    while (!over) {
      abort = new AbortController()
      try {
        const next = await nextVoice(state?.v ?? 0, client, inFront(), abort.signal)
        if (over) return
        if (next.v !== state?.v) {
          state = next
          notify()
        }
      } catch {
        if (over) return
        if (abort.signal.aborted) continue
        // Hune est fermé : ne pas rester bloqué sur « J'écris ta phrase… »
        if (state) {
          state = { ...state, v: 0, phase: 'idle', level: 0, ready: false }
          notify()
        }
        await sleep(3_000)
      }
    }
  })()
  return () => {
    over = true
    abort.abort()
    window.removeEventListener('focus', again)
    window.removeEventListener('blur', again)
    document.removeEventListener('visibilitychange', again)
  }
}

export function useVoice(client: string): VoiceState | null {
  // Une seule lecture par fenêtre, tant que quelqu'un l'affiche.
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    stop ??= isLive ? follow(client) : demoVoice.subscribe(() => { state = demoVoice.state; notify() })
    return () => {
      listeners.delete(cb)
      if (listeners.size === 0) { stop?.(); stop = null }
    }
  }, () => state)
}

/** Donne chaque phrase dite à cette fenêtre, une seule fois. */
export function useHeard(client: string, onHeard: (text: string) => void) {
  const voice = useVoice(client)
  const hear = useRef(onHeard)
  useEffect(() => { hear.current = onHeard })
  const taken = useRef(0)
  const mine = voice?.ready && voice.target === client ? voice.id : 0
  useEffect(() => {
    if (!mine || taken.current === mine) return
    taken.current = mine
    takeVoice(mine, client).then((text) => { if (text) hear.current(text) }, () => {})
  }, [mine, client])
  return voice
}
