import { useEffect, useState } from 'react'
import { searchCategories, topCategories } from '../../core/api'
import type { TwitchCategory } from '../../core/types'
import { guessGame, lookups, nickname } from './guessGame'
import { bestCategory } from './planChoices'

/** Le jeu nommé par la personne (« sur Elden Ring ») : celui qu'elle a dit, même mal écrit. */
async function named(name: string) {
  const { top, mine } = await topCategories()
  const near = guessGame(['live', name].join(' '), [...top, ...mine.map((n) => ({ id: '', boxArtUrl: '', name: n }))])
  const said = nickname(name)
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  if (near?.id && plain(near.name) === plain(said)) return near
  return bestCategory(said, await searchCategories(said)) ?? (near?.id ? near : near && bestCategory(near.name, await searchCategories(near.name)))
}

/** Le jeu deviné : d'abord parmi les plus regardés et ses jeux Steam, puis par une recherche sur Twitch. */
async function guessed(title: string, wide: boolean) {
  const { top, mine } = await topCategories()
  const near = guessGame(title, [...top, ...mine.map((n) => ({ id: '', boxArtUrl: '', name: n }))])
  if (near?.id) return near
  if (near) return bestCategory(near.name, await searchCategories(near.name))
  for (const q of wide ? lookups(title) : []) {
    const found = guessGame(title, await searchCategories(q), true)
    if (found) return found
  }
  return null
}

export interface Clue {
  text: string
  /** `name` : la personne a nommé le jeu. `title` : à deviner dans le titre. `sentence` : dans sa phrase, sans chercher plus loin. */
  from: 'name' | 'title' | 'sentence'
}

/** La catégorie que dit cet indice. undefined : la réponse n'est pas encore là ; null : rien de sûr. */
export function useGuess(clue: Clue | null): TwitchCategory | null | undefined {
  const text = clue?.text.trim() ?? ''
  const from = clue?.from
  const key = `${from}:${text}`
  const [answer, setAnswer] = useState<{ key: string; found: TwitchCategory | null } | null>(null)
  const first = answer === null
  useEffect(() => {
    if (text.length < 2) return
    let cancelled = false
    const done = (found: TwitchCategory | null) => { if (!cancelled) setAnswer({ key, found }) }
    // Le titre se tape lettre par lettre : on attend une petite pause.
    const id = setTimeout(() => { (from === 'name' ? named(text) : guessed(text, from === 'title')).then(done, () => done(null)) }, first ? 0 : 400)
    return () => { cancelled = true; clearTimeout(id) }
  }, [text, from, key, first])
  if (text.length < 2) return null
  return answer?.key === key ? answer.found : undefined
}
