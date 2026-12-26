// « À traiter » : ce qui demande ton attention, tous modules confondus.
// Logique séparée de l'affichage pour pouvoir la tester (attention.test.ts).
import type { AlertAction } from '../actions/actions'
import type { HomeOverview, Machine, Metrics, Proc, Status, TwitchOverview, UpdateInfo } from '../../core/types'
import type { Issue } from '../security/issues'
import { watchList } from '../server/watch'

export interface Attention {
  /** ok = simple information (live prévu, mise à jour…) */
  level: Status
  text: string
  where: string
  href: string
  /** ce que Hune peut faire d'un clic */
  action?: AlertAction
  /** mémoire pleine : les programmes qui en prennent le plus */
  heavy?: Proc[]
}

/** Sujet d'une ligne : la page où elle mène, « hune » pour une mise à jour. Sert à en masquer. */
export const topicOf = (t: Attention) => (t.href.startsWith('#/') ? t.href.slice(2) : 'hune')

export interface AttentionInput {
  machines: Machine[]
  metrics: Record<string, Metrics>
  issues: (Issue & { machine: string })[]
  home: HomeOverview | null
  twitch: TwitchOverview | null
  update: UpdateInfo | null
  now: Date
}

const order: Record<Status, number> = { critical: 0, warning: 1, ok: 2 }

export function findAttention(i: AttentionInput): Attention[] {
  const out: Attention[] = []
  for (const m of i.machines) if (!m.online) out.push({ level: m.server ? 'warning' : 'critical', text: 'Machine hors ligne', where: m.name, href: '#/home' })
  for (const m of i.machines) for (const text of watchList(m)) out.push({ level: 'warning', text, where: m.name, href: '#/home' })
  for (const s of i.issues) out.push({ level: s.level, text: s.text, where: s.machine, href: '#/security', action: s.action })

  const t = i.home?.thresholds
  for (const m of Object.values(i.metrics)) {
    if (!t) break
    const machine = i.machines.find((x) => x.id === m.machineId)
    const where = machine?.name ?? m.machineId
    const href = machine?.server ? '#/home' : '#/care' // « Mon PC » ne nettoie que ce PC
    for (const d of m.disks) {
      const p = d.totalGb ? (d.usedGb / d.totalGb) * 100 : 0
      if (p >= t.diskWarning) {
        const free = Math.max(0, d.totalGb - d.usedGb)
        out.push({ level: p >= t.diskCritical ? 'critical' : 'warning', text: `Disque ${d.mount} plein à ${Math.round(p)} % (${free.toFixed(0)} Go libres)`, where, href })
      }
    }
    const ram = m.ramTotalGb ? (m.ramUsedGb / m.ramTotalGb) * 100 : 0
    if (ram >= t.ram) out.push({ level: 'warning', text: `Mémoire utilisée à ${Math.round(ram)} %`, where, href, heavy: i.home?.processes.machineId === m.machineId ? i.home.processes.byRam : undefined })
  }

  for (const b of i.home?.backups ?? []) {
    if (b.lastStatus === 'failed') out.push({ level: 'critical', text: `Sauvegarde « ${b.name} » en échec${b.lastError ? ` : ${b.lastError}` : ''}`, where: 'HUNE Network', href: '#/home', action: { kind: 'backup', target: b.id, name: b.name } })
  }

  const tw = i.twitch
  if (tw?.live) out.push({ level: 'ok', text: `En live : ${tw.live.title} (${tw.live.viewerCount} spectateurs)`, where: 'Twitch', href: '#/stream' })
  if (tw?.error) out.push({ level: 'warning', text: `Twitch : ${tw.error}`, where: 'Twitch', href: '#/stream' })
  const in24h = i.now.getTime() + 24 * 3_600_000
  for (const p of tw?.plans ?? []) {
    const start = new Date(p.start).getTime()
    if (start >= i.now.getTime() && start <= in24h) {
      const at = new Date(start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
      out.push({ level: 'ok', text: `Live prévu à ${at} : ${p.title}`, where: 'Twitch', href: '#/stream' })
    }
  }

  if (i.update?.available) out.push({ level: 'ok', text: `Nouvelle version ${i.update.latest} disponible (bouton en haut)`, where: 'Hune', href: i.update.notesUrl })

  return out.sort((a, b) => order[a.level] - order[b.level])
}
