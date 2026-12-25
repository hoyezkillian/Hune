// Règles et textes de « Tout ranger », séparés de l'affichage pour être testés.
import { timeAgo } from '../../core/format'
import type { TidyApp, TidyOverview, TidyReopened, TidyReport, TidyRequest, TidyStash, TidyTab } from '../../core/types'

/** Ce que la personne a coché ou décoché elle-même ; le reste suit la proposition de Hune. */
export type Picks = Record<string, boolean>
export const appKey = (a: TidyApp) => `app:${a.name}`
export const tabKey = (client: string, t: TidyTab) => `tab:${client}:${t.id}`
export const isPicked = (picks: Picks, key: string, byDefault: boolean) => picks[key] ?? byDefault

export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`
const list = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

/** « 4 applis et 12 onglets », « 1 onglet », "" si rien */
export const count = (apps: number, tabs: number) =>
  list([apps ? plural(apps, 'appli') : '', tabs ? plural(tabs, 'onglet') : ''].filter(Boolean))

export function buildRequest(data: TidyOverview, picks: Picks): TidyRequest {
  return {
    apps: data.apps.filter((a) => isPicked(picks, appKey(a), a.selected)).map((a) => a.name),
    tabs: data.tabs
      .map((g) => ({ client: g.client, ids: g.tabs.filter((t) => isPicked(picks, tabKey(g.client, t), t.selected)).map((t) => t.id) }))
      .filter((g) => g.ids.length > 0),
    // Pendant un live ou un jeu, un choix ne vaut que pour cette fois.
    choices: Object.fromEntries(data.apps.filter((a) => a.reason !== 'live' && a.reason !== 'game' && appKey(a) in picks).map((a) => [a.name, picks[appKey(a)]])),
  }
}

export const requestSize = (r: TidyRequest) => ({ apps: r.apps.length, tabs: r.tabs.reduce((n, g) => n + g.ids.length, 0) })

export function appNote(a: TidyApp): string {
  switch (a.reason) {
    case 'game': return 'Ton jeu en cours'
    case 'live': return 'Tu es en live'
    case 'ambient': return 'Peut-être en train de jouer du son'
    case 'kept': return 'Tu préfères la garder'
    case 'recent': return 'Tu viens de l’utiliser'
    default: return a.lastUsed ? `Utilisée ${timeAgo(a.lastUsed)}` : 'Pas utilisée depuis que Hune est lancé'
  }
}

export const tabNote = (t: TidyTab) => (t.audible ? 'Joue du son' : t.pinned ? 'Épinglé' : host(t.url))

export function host(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

export const stashTabs = (s: TidyStash) => s.browsers.reduce((n, b) => n + b.windows.reduce((m, w) => m + w.length, 0), 0)

/** Bilan en phrases simples. ok : tout ce qui était coché est rangé. */
export function tidySummary(r: TidyReport): { ok: boolean; lines: string[] } {
  const lines: string[] = []
  const done = count(r.apps, r.tabs)
  if (done) lines.push(`Rangé : ${done}. Tout est gardé dans « Mis de côté ».`)
  if (r.waiting.length) lines.push(`Encore ouvert : ${list(r.waiting)}. Regarde sa fenêtre, on te demande peut-être d’enregistrer ton travail.`)
  if (r.refused.length) lines.push(`Windows n’a pas laissé Hune fermer ${list(r.refused)}. Ferme-le toi-même.`)
  if (r.tabsLeft) lines.push(`${plural(r.tabsLeft, 'onglet')} encore ouvert${r.tabsLeft > 1 ? 's' : ''} : la page te demande peut-être si tu veux vraiment la quitter.`)
  if (!lines.length) lines.push('Rien n’a été fermé.')
  return { ok: r.waiting.length + r.refused.length + r.tabsLeft === 0, lines }
}

export function reopenSummary(r: TidyReopened): { ok: boolean; lines: string[] } {
  const done = count(r.apps, r.tabs)
  const lines = done ? [`Rouvert : ${done}.`] : []
  if (r.failed.length) lines.push(`Impossible de rouvrir ${list(r.failed)}.`)
  return { ok: r.failed.length === 0, lines }
}
