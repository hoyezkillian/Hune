import { useEffect, useState } from 'react'
import { searchCategories } from '../../core/api'
import type { TwitchCategory } from '../../core/types'

/** Les catégories de Twitch pour ce qu'on tape. null : la réponse n'est pas encore là. */
export function useCategories(query: string, waitMs = 300): TwitchCategory[] | null {
  const q = query.trim()
  const [found, setFound] = useState<{ q: string; list: TwitchCategory[] } | null>(null)
  useEffect(() => {
    if (q.length < 2) return
    let cancelled = false
    const answer = (list: TwitchCategory[]) => { if (!cancelled) setFound({ q, list }) }
    const id = setTimeout(() => { searchCategories(q).then(answer, () => answer([])) }, waitMs)
    return () => { cancelled = true; clearTimeout(id) }
  }, [q, waitMs])
  if (q.length < 2) return []
  return found?.q === q ? found.list : null
}
