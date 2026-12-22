const EVENT = 'hune:search'

/** Ouvre la recherche depuis n'importe quel bouton. */
export const openSearch = () => window.dispatchEvent(new Event(EVENT))

export function onOpenSearch(cb: () => void) {
  window.addEventListener(EVENT, cb)
  return () => window.removeEventListener(EVENT, cb)
}

/** Mac : Cmd+K ; ailleurs : Ctrl+K */
export const shortcutLabel = /mac|iphone|ipad/i.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'
