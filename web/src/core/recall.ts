// Mémoire courte des réponses de Hune : une page déjà vue s'ouvre tout de suite avec ce qu'elle
// montrait, pendant que la réponse fraîche arrive. En mémoire seulement, jamais sur le disque.

const MAX_AGE = 2 * 60_000 // au-delà, mieux vaut attendre que montrer du vieux
const answers = new Map<string, { at: number; data: unknown }>()
let writes = 0

export function recall<T>(path: string, now = Date.now()): T | null {
  const a = answers.get(path)
  return a && now - a.at < MAX_AGE ? (a.data as T) : null
}

/** À prendre avant de lire : si quelque chose a été modifié entre-temps, la réponse n'est pas gardée. */
export function keeper(path: string): (data: unknown, now?: number) => void {
  const before = writes
  return (data, now = Date.now()) => {
    if (before === writes) answers.set(path, { at: now, data })
  }
}

/** Après toute modification : un formulaire ne doit jamais rouvrir avec l'ancien réglage. */
export function forget() {
  writes++
  answers.clear()
}
