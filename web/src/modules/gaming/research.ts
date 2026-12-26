// La recherche à lancer dans « Bloqué sur … ? », demandée à l'Assistant ou dans Ctrl+K avant que la page s'ouvre.
import { useSyncExternalStore } from 'react'
import { selectGame } from '../../core/goto'

let asked: { appId: number; query: string } | null = null
let count = 0
const listeners = new Set<() => void>()

export function askResearch(appId: number, query: string) {
  selectGame(appId)
  asked = { appId, query }
  count++
  listeners.forEach((l) => l())
}

/** Change à chaque demande : la carte repart de zéro. */
export const useResearchCount = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => count)

export const waitingResearch = (appId: number) => (asked?.appId === appId ? asked.query : '')

/** Une seule fois : revenir sur la page ne relance pas la recherche. */
export function takeResearch(appId: number): string {
  const query = waitingResearch(appId)
  if (query) asked = null
  return query
}
