// Une phrase à poser dans le champ de l'Assistant, sans l'envoyer : la personne la relit, puis valide.
const EVENT = 'hune:try'

export const tryPhrase = (phrase: string) => { window.dispatchEvent(new CustomEvent(EVENT, { detail: phrase })) }

export function onTry(write: (phrase: string) => void): () => void {
  const listen = (e: Event) => write(String((e as CustomEvent).detail))
  window.addEventListener(EVENT, listen)
  return () => window.removeEventListener(EVENT, listen)
}
