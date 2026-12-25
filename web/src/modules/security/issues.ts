// Repère ce qui mérite l'attention dans un rapport de sécurité.
// Logique séparée de l'affichage pour pouvoir la tester (issues.test.ts).
import { agree } from '../../core/format'
import type { AlertAction } from '../actions/actions'
import type { Risk, SecurityReport, Status } from '../../core/types'

export interface Issue {
  level: Exclude<Status, 'ok'>
  text: string
  /** Quoi faire, en une phrase, quand il y a un geste simple */
  fix?: string
  /** ce que Hune peut faire d'un clic (modules/actions) */
  action?: AlertAction
}

const defender: AlertAction = { kind: 'open-defender', target: '' }

export function findIssues(r: SecurityReport): Issue[] {
  const out: Issue[] = []
  const p = r.protection
  if (p.available && p.antivirus.length > 0 && !p.defenderEnabled && p.antivirus.every((a) => /defender/i.test(a))) {
    out.push({ level: 'critical', text: 'Ton antivirus est désactivé', fix: 'Ouvre « Sécurité Windows » et réactive la protection.', action: defender })
  }
  if (p.defenderEnabled && !p.realTime) out.push({ level: 'critical', text: 'La protection permanente est coupée', fix: 'Ouvre « Sécurité Windows » › Protection contre les virus, et réactive-la.', action: defender })
  if (p.threatsActive > 0) out.push({ level: 'critical', text: agree(p.threatsActive, `${p.threatsActive} menace(s) trouvée(s) et pas encore supprimée(s)`), fix: 'Ouvre ton antivirus et lance le nettoyage.', action: defender })
  if (p.antivirus.length > 1) out.push({ level: 'warning', text: `Plusieurs antivirus installés (${p.antivirus.join(', ')})`, fix: 'Ils se gênent : gardes-en un seul.' })
  if (p.signatureUpdated) {
    const days = (Date.now() - new Date(p.signatureUpdated).getTime()) / 86_400_000
    if (days > 3) out.push({ level: 'warning', text: `Antivirus pas à jour depuis ${Math.floor(days)} jours`, fix: 'Lance Windows Update.', action: defender })
  }
  for (const f of p.firewall) {
    if (f.enabled) continue
    const windows = /^(domain|private|public)$/i.test(f.profile)
    out.push({
      level: 'critical', text: `Pare-feu désactivé (${f.profile})`,
      fix: windows ? 'Sans lui, les autres appareils du réseau peuvent essayer d’entrer sur ton PC.' : undefined,
      action: windows ? { kind: 'firewall-on', target: f.profile } : undefined,
    })
  }

  for (const s of r.services.items) {
    const name = s.displayName || s.name
    const start: AlertAction = { kind: 'start-service', target: s.name, name }
    if (s.expected === 'running' && s.state !== 'running' && s.state !== 'failed' && s.state !== 'disabled') out.push({ level: 'warning', text: `Service ${s.name} arrêté`, action: start })
    if (s.state === 'disabled') out.push({ level: 'warning', text: `Service ${s.displayName || s.name} désactivé`, action: start })
    if (s.expected === 'stopped' && s.state === 'running') out.push({ level: 'warning', text: `${s.displayName || s.name} est actif`, action: { kind: 'stop-service', target: s.name, name } })
    if (s.state === 'failed') out.push({ level: 'critical', text: `Service ${s.name} en échec`, action: start })
  }

  const ev = r.events.items
  const critical = ev.filter((e) => e.severity === 'critical').length
  if (critical) out.push({ level: 'critical', text: agree(critical, `${critical} événement(s) urgent(s) ces dernières heures`), fix: 'Regarde les lignes rouges dans l’onglet « Activité ».' })
  return dedupe(out)
}

function dedupe(issues: Issue[]) {
  const seen = new Set<string>()
  return issues.filter((i) => (seen.has(i.text) ? false : (seen.add(i.text), true)))
}

/** Regroupe les connexions par programme, du plus bavard au plus discret */
export function groupConnections(r: SecurityReport) {
  const map = new Map<string, { process: string; total: number; internet: number; remotes: Map<string, number> }>()
  for (const c of r.connections) {
    let g = map.get(c.process)
    if (!g) {
      g = { process: c.process, total: 0, internet: 0, remotes: new Map() }
      map.set(c.process, g)
    }
    g.total++
    if (c.scope === 'internet') g.internet++
    const key = `${c.remoteIp}:${c.remotePort}`
    g.remotes.set(key, (g.remotes.get(key) ?? 0) + 1)
  }
  return [...map.values()]
    .map((g) => ({ ...g, remotes: [...g.remotes.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k) }))
    .sort((a, b) => b.total - a.total || a.process.localeCompare(b.process))
}

/** Couleur du score de risque : élevé = critique, modéré = avertissement */
export const riskStatus = (r: Risk): Status => (r.level === 'high' ? 'critical' : r.level === 'medium' ? 'warning' : 'ok')
export const riskLabel = { low: 'faible', medium: 'modéré', high: 'élevé' } as const
