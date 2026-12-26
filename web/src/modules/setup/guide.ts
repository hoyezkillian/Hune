// Ce que le premier lancement affiche : la question, la visite, ou rien. Ouvert tout seul au
// premier démarrage (FirstRun.tsx), puis à la demande (Réglages, Ctrl+K, Premier lancement).
import { useSyncExternalStore } from 'react'
import type { ProfileId } from './profiles'

export type Guide = { view: 'ask' } | { view: 'assistant' } | { view: 'tour'; profile: ProfileId } | null

let guide: Guide = null
const listeners = new Set<() => void>()

export function showGuide(next: Guide) {
  guide = next
  listeners.forEach((l) => l())
}

export const useGuide = () =>
  useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  }, () => guide)
