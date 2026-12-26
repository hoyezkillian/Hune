// Le lien avec la fenêtre Windows posée par-dessus le jeu (agent/internal/panel/window_windows.go) :
// la page lui dit quand se fermer, se déplacer ou changer de hauteur ; elle répond par son état.
import { useSyncExternalStore } from 'react'

/** open : on clique dedans. kept : discret, les clics vont au jeu. voice : pareil,
 *  le temps d'une phrase dite au micro. closed : invisible. */
export type PanelState = 'open' | 'kept' | 'voice' | 'closed'
export interface HostState { state: PanelState; minimized: boolean }

type Say = 'ready' | 'close' | 'off' | 'drag' | 'voice-end' | `size:${number}` | `drawn:${PanelState}`
interface WebView { postMessage: (message: string) => void }

const webview = (globalThis as unknown as { chrome?: { webview?: WebView } }).chrome?.webview

export const tellHost = (message: Say) => webview?.postMessage(message)

/** Lit l'annonce de la fenêtre ; ce qu'on ne comprend pas ne change rien. */
export function readHost(detail: unknown, before: HostState): HostState {
  const d = detail as Partial<HostState> | null
  const state = d?.state
  if (state !== 'open' && state !== 'kept' && state !== 'voice' && state !== 'closed') return before
  return { state, minimized: d?.minimized === true }
}

// Ouverte à la main dans un navigateur, la page montre le panneau ouvert.
let host: HostState = { state: webview ? 'closed' : 'open', minimized: false }

export const useHost = () => useSyncExternalStore((cb) => {
  const hear = (e: Event) => { host = readHost((e as CustomEvent).detail, host); cb() }
  window.addEventListener('hune-panel', hear)
  return () => window.removeEventListener('hune-panel', hear)
}, () => host)
