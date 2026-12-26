// Les petites notifications dans Hune. N'importe quel module en montre une avec popup({ … }) : elle
// n'apparaît que si la personne les a allumées, et cette sorte aussi (Réglages, Notifications).
// Celles qui viennent de l'agent (alertes, tâches finies, rappels) sont lues par Popups.tsx.
//
// Règles à garder : jamais plus de trois à l'écran ; elles s'en vont seules, sauf un rappel ou `stay` ;
// elles ne prennent jamais le clavier.
import { useSyncExternalStore } from 'react'
import { getPrefs, type PopupKind } from '../../core/prefs'

export interface PopupButton { label: string; run: () => unknown; main?: boolean }

export interface Popup {
  /** Deux fois le même id : la nouvelle remplace l'ancienne */
  id: string
  kind: PopupKind
  title: string
  text?: string
  tone?: 'warning' | 'critical'
  /** La page (et la carte) qui en dit plus. Rien ne s'affiche si on est déjà dessus. */
  go?: { route: string; anchors?: string[] }
  buttons?: PopupButton[]
  /** Reste jusqu'à ce qu'on la ferme */
  stay?: boolean
}

export const MAX_SHOWN = 3
let waiting: Popup[] = []
const listeners = new Set<() => void>()
const set = (next: Popup[]) => { waiting = next; listeners.forEach((l) => l()) }

/** Coupées au départ (règle du propriétaire), sauf les rappels : la personne vient de les demander. */
export const allowed = (kind: PopupKind, prefs = getPrefs()) => (kind === 'reminder' || prefs.popups) && !prefs.popupsOff.includes(kind)

/** Montre une petite notification. Faux si elle est coupée dans les Réglages. */
export function popup(p: Popup): boolean {
  if (!allowed(p.kind)) return false
  // Une rafale ne remplit pas l'écran : les plus anciennes qui partent seules laissent la place.
  const others = waiting.filter((x) => x.id !== p.id)
  const extra = others.length + 1 - MAX_SHOWN
  const old = extra > 0 ? others.filter((x) => !x.stay).slice(0, extra) : []
  set([...others.filter((x) => !old.includes(x)), p])
  return true
}
export const closePopup = (id: string) => { if (waiting.some((p) => p.id === id)) set(waiting.filter((p) => p.id !== id)) }

export const shownPopups = () => waiting
export const usePopups = () => useSyncExternalStore((cb) => {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}, shownPopups)

/** Temps d'affichage, en ms */
export const staysFor = (p: Popup) => (p.tone ? 14_000 : 8_000)
