import { mark } from '../../core/format'
import type { Savings, SavingsTotals } from '../../core/types'

const s = (n: number) => mark(n)

/** « 12 applis et 9 onglets », sans jamais écrire « 0 onglet ». */
export function countText(apps: number, tabs: number): string {
  return [apps > 0 && `${apps} appli${s(apps)}`, tabs > 0 && `${tabs} onglet${s(tabs)}`].filter(Boolean).join(` ${'et'} `)
}

/** « 1 appli fermée », « 3 applis et 5 onglets fermés » */
export function closedText({ closedApps: apps, closedTabs: tabs }: SavingsTotals): string {
  if (apps + tabs === 0) return ''
  return `${countText(apps, tabs)} fermé${tabs === 0 ? 'e' : ''}${s(apps + tabs)}`
}

export const isEmpty = (t: SavingsTotals) => t.apps + t.tabs + t.closedApps + t.closedTabs === 0

/** Depuis le début, seulement quand ça dit plus que la semaine. */
export function totalText({ total, week, since }: Savings): string {
  if (!since || total.apps + total.tabs <= week.apps + week.tabs) return ''
  const day = new Date(`${since}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  return `Depuis le ${day.replace(/^1 /, '1er ')} : ${countText(total.apps, total.tabs)}.`
}
