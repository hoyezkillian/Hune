import { useState } from 'react'

/**
 * Croix des listes de tâches finies : la ligne part tout de suite, et revient si Hune refuse.
 * Aucun fichier n'est touché. `remove` prévient l'agent (en démo, rien à prévenir).
 */
export function useDismiss<T extends { id: string; state: string }>(jobs: T[], remove: (id: string) => Promise<unknown>) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState('')
  const shown = jobs.filter((j) => !hidden.has(j.id))
  const finished = shown.filter((j) => j.state !== 'running').map((j) => j.id)

  async function dismiss(ids: string[]) {
    setError('')
    setHidden((h) => new Set([...h, ...ids]))
    const results = await Promise.allSettled(ids.map(remove))
    const failed = ids.filter((_, i) => results[i].status === 'rejected')
    if (failed.length === 0) return
    setHidden((h) => new Set([...h].filter((id) => !failed.includes(id))))
    setError('La ligne n’a pas pu être retirée. Réessaie.')
  }

  return { shown, finished, error, dismiss }
}
