// Les questions sur le PC auxquelles Hune répond seul, sans IA : place libre, état, programmes
// gourmands, protection… Rien n'est lu avant que la question soit posée.
import { agree, dec, formatGb, formatUptime, pct, timeAgo } from '../../core/format'
import type { HomeOverview, Machine, Metrics, SecurityReport } from '../../core/types'
import { language } from '../../i18n'
import { tokenize } from '../search/match'

export interface PcFacts {
  machine: Machine | null
  metrics: Metrics | null
  home: HomeOverview | null
  security: SecurityReport | null
  now: Date
}

/** `see` : l'endroit de Hune qui en dit plus (id de commands.ts) */
export interface Fact { text: string; see: string[] }

interface Topic { fr: RegExp; en: RegExp; tell: (f: PcFacts) => Fact | null }

const ram = (mb: number) => (mb >= 1024 ? `${dec(mb / 1024)} Go` : `${Math.round(mb)} Mo`)
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

// Les phrases sont relues sans accents ni ponctuation : « Combien d’espace ? » → « combien d espace ».
const topics: Topic[] = [
  {
    fr: /^(il me |il )?(reste|combien).*\b(place|espace|stockage|disque|disques)\b|^(quelle|quel).*\b(place|espace)\b.*(reste|libre|dispo)/,
    en: /\b(how much|how many|what).*\b(space|storage|disk|disks|room)\b.*\b(left|free|available|have)\b|\bfree (disk )?space\b.*\b(left|have)\b/,
    tell: ({ metrics }) => {
      if (!metrics?.disks.length) return null
      const parts = metrics.disks.map((d) => `${formatGb(Math.max(0, d.totalGb - d.usedGb))} sur le disque ${d.mount.replace(/:$/, '')}`)
      const full = metrics.disks.find((d) => pct(d.usedGb, d.totalGb) >= 85)
      return { text: `Il te reste ${list(parts)}.${full ? ` Le disque ${full.mount.replace(/:$/, '')} est presque plein.` : ''}`, see: ['clean', 'disks'] }
    },
  },
  {
    fr: /^(comment (va|vas|se porte)|est ce que).*\b(pc|ordi|ordinateur)\b.*\b(va|bien|sante|forme)?$|^(mon |le )?(pc|ordi|ordinateur) va( t il)? bien|^comment va (mon |le )?(pc|ordi|ordinateur)|^tout va bien( sur mon (pc|ordi))?$/,
    en: /^(how is|hows|how s) (my )?(pc|computer)\b|^is (my )?(pc|computer) (ok|okay|fine|healthy|doing)|^is everything (ok|okay|fine)/,
    tell: ({ metrics: m }) => {
      if (!m) return null
      const memory = pct(m.ramUsedGb, m.ramTotalGb)
      const disk = m.disks.find((d) => pct(d.usedGb, d.totalGb) >= 90)
      const worry = [m.cpuPercent >= 90 && 'il travaille à fond', memory >= 90 && 'sa mémoire est presque pleine', disk && `le disque ${disk.mount.replace(/:$/, '')} est presque plein`].filter((w): w is string => !!w)
      const numbers = `Processeur à ${Math.round(m.cpuPercent)} %, mémoire à ${Math.round(memory)} %.`
      // Un pic d'activité n'est pas une panne, mais « tout va bien » sonnerait faux.
      if (!worry.length && m.cpuPercent >= 75) return { text: `Rien de grave, mais il est bien occupé. ${numbers}`, see: ['slow', 'home'] }
      return { text: worry.length ? `Attention : ${list(worry)}. ${numbers}` : `Oui, tout va bien. ${numbers}`, see: worry.length ? ['slow', 'home'] : ['home'] }
    },
  },
  {
    fr: /^(qu est ce qui|qu est|quoi|qui|quel|quelle|quels|quelles).*\b(consomme|consomment|utilise|utilisent|prend|prennent|bouffe|mange|gourmand|gourmands|ram|memoire|processeur|cpu)\b/,
    en: /^(what|which|who).*\b(using|uses|eating|eats|taking|hogging|ram|memory|cpu|processor)\b/,
    tell: ({ home }) => {
      const top = home?.processes.byRam.slice(0, 3)
      if (!top?.length) return null
      return { text: `En ce moment, ce qui prend le plus de mémoire : ${list(top.map((p) => `${p.name} (${ram(p.ramMb)})`))}.`, see: ['slow', 'processes'] }
    },
  },
  {
    fr: /^(depuis (quand|combien)|combien de temps).*\b(allume|demarre|tourne|redemarre|redemarrage)\b/,
    en: /^(how long|since when|when).*\b(on|running|uptime|restarted|rebooted|last restart)\b/,
    tell: ({ machine }) => (machine?.online ? { text: `Ton PC est allumé depuis ${formatUptime(machine.uptimeSeconds)}.`, see: ['home'] } : null),
  },
  {
    fr: /\b(protege|protegee|antivirus|pare feu|virus|securise|en securite)\b/,
    en: /\b(protected|antivirus|firewall|virus|viruses|secure|safe)\b/,
    tell: ({ security }) => {
      const p = security?.protection
      if (!p?.available) return null
      const off = p.firewall.filter((f) => !f.enabled).length
      const threats = Math.max(0, p.threatsActive)
      if (threats) return { text: agree(threats, `Attention : ${threats} menace(s) encore active(s) sur ton PC.`), see: ['security'] }
      if (!p.realTime || off) return { text: !p.realTime ? 'Attention : la protection de ton antivirus est coupée.' : 'Attention : ton pare-feu est coupé, au moins en partie.', see: ['security'] }
      return { text: `Ton antivirus est actif et ton pare-feu aussi. ${p.threatsActive === 0 ? 'Aucune menace en cours.' : ''}`.trim(), see: ['security'] }
    },
  },
  {
    fr: /^(quand|de quand|ma derniere|quelle|est ce que|a quand).*\b(sauvegarde|sauvegardes|sauvegarder|sauvegarde s)\b/,
    en: /^(when|what|is|are|did|my last).*\b(backup|backups|backed up)\b/,
    tell: ({ home }) => {
      if (!home) return null
      const done = home.backups.filter((b) => b.lastRun && b.lastStatus === 'success').sort((a, b) => b.lastRun!.localeCompare(a.lastRun!))[0]
      return { text: done ? `Ta dernière sauvegarde réussie est « ${done.name} », ${timeAgo(done.lastRun!)}.` : 'Tu n’as pas encore de sauvegarde réussie.', see: ['backups'] }
    },
  },
  {
    fr: /^(il est )?quelle heure|^on est quel jour|^(quel jour|quelle date)/,
    en: /^what (time|day|date)|^what s the (time|date)|^whats the (time|date)/,
    tell: ({ now }) => ({
      text: `Il est ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, ${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.`, see: [],
    }),
  },
]

const topicOf = (raw: string, lang = language) => {
  const text = tokenize(raw).join(' ')
  return topics.find((t) => t[lang].test(text))
}

/** La phrase demande-t-elle un chiffre que Hune connaît ? */
export const asksFact = (raw: string, lang = language) => topicOf(raw, lang) !== undefined
export const tellFact = (raw: string, facts: PcFacts, lang = language): Fact | null => topicOf(raw, lang)?.tell(facts) ?? null
