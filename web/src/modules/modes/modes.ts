// Textes et petites règles des modes, séparés de l'affichage pour être testés.
import type { Mode, ModeId, ModeResult } from '../../core/types'

export const modeInfo: Record<ModeId, { name: string; hint: string }> = {
  game: { name: 'Jeu', hint: 'Tes jeux et tes amis, sans rien qui ralentit le PC.' },
  work: { name: 'Travail', hint: 'Tes outils ouverts, les distractions fermées.' },
  evening: { name: 'Soirée', hint: 'Musique, films et séries, le travail est rangé.' },
}

const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`

/** Bilan en phrases simples. ok : tout s'est passé comme prévu. */
export function summary(results: ModeResult[]): { ok: boolean; lines: string[] } {
  const of = (...a: ModeResult['action'][]) => results.filter((r) => a.includes(r.action)).map((r) => r.name)
  const lines: string[] = []
  const opened = of('opened')
  const already = of('already')
  const closed = of('closed')
  const waiting = of('waiting')
  const refused = of('refused')
  const failed = of('failed')
  const spared = of('spared')
  if (opened.length) lines.push(`Ouvert : ${list(opened)}.`)
  if (already.length) lines.push(`Déjà ouvert : ${list(already)}.`)
  if (closed.length) lines.push(`Fermé : ${list(closed)}.`)
  if (waiting.length) lines.push(`Pas encore fermé : ${list(waiting)}. Regarde sa fenêtre, il te demande peut-être d’enregistrer ton travail.`)
  if (refused.length) lines.push(`Windows n’a pas laissé Hune fermer ${list(refused)}. Ferme-le toi-même.`)
  if (spared.length) lines.push(`Laissé ouvert : ${list(spared)}. Le fermer pourrait gêner Windows ou ton live.`)
  if (failed.length) lines.push(`Impossible d’ouvrir ${list(failed)}. Vérifie qu’il est toujours installé.`)
  if (!lines.length) lines.push('Rien à faire : tout était déjà en place.')
  return { ok: waiting.length + refused.length + failed.length === 0, lines }
}

/** Démo : le résultat qu'aurait donné l'application. */
export const demoResults = (m: Mode): ModeResult[] => [
  ...m.open.map((i) => ({ name: i.name, action: 'opened' as const })),
  ...m.close.map((p) => ({ name: p.label, action: 'closed' as const })),
]

const browsers = ['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi']
/** Fermer un navigateur ferme aussi l'onglet de Hune : la page prévient. */
export const isBrowser = (name: string) => browsers.includes(name)

/** « netflix.com » ou une adresse complète ; null si ce n'est pas un site. */
export function parseSite(raw: string): { id: string; name: string } | null {
  const text = raw.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const u = new URL(text.includes('://') ? text : `https://${text}`)
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || u.username) return null
    return { id: u.href, name: u.hostname.replace(/^www\./, '') }
  } catch {
    return null
  }
}
