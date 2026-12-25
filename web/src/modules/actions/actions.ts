// Ce qu'on peut faire depuis une alerte, avec des mots simples.
// Logique séparée de l'affichage pour pouvoir la tester (actions.test.ts).
// Les actions elles-mêmes sont faites et revérifiées par l'agent (agent/internal/actions).
import type { ActionsState, SecurityEvent } from '../../core/types'

export type ActionKind = 'block' | 'unblock' | 'close' | 'start-service' | 'stop-service' | 'firewall-on' | 'open-defender' | 'backup'

export interface AlertAction {
  kind: ActionKind
  /** adresse, programme, service, profil du pare-feu ou identifiant de sauvegarde */
  target: string
  /** nom lisible, si différent de target */
  name?: string
}

const baseName = (n: string) => n.trim().toLowerCase().replace(/\.exe$/, '')
export const prettyName = (n: string) => n.replace(/\.exe$/i, '')

export const isIp = (s: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) || (s.includes(':') && /^[0-9a-f:.]+$/i.test(s))
const isLocalIp = (s: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd]|fe80:)/i.test(s.replace(/^::ffff:/i, ''))

export const isBlocked = (state: ActionsState, ip: string) => state.blocked.some((b) => b.ip === ip.replace(/^::ffff:/i, ''))

/** Bloquer une adresse, ou la débloquer si elle l'est déjà */
export function ipAction(state: ActionsState, ip: string | undefined): AlertAction | null {
  if (!ip || !isIp(ip)) return null
  return { kind: isBlocked(state, ip) ? 'unblock' : 'block', target: ip }
}

/** Fermer un programme, sauf ceux dont le PC a besoin et ceux qu'on n'a pas su nommer */
export function closeAction(state: ActionsState, process: string): AlertAction | null {
  const b = baseName(process)
  if (!b || b === 'inconnu' || /^pid \d+$/.test(b) || state.protected.includes(b)) return null
  return { kind: 'close', target: process, name: prettyName(process) }
}

/** Action proposée pour une ligne du journal ou de l'historique */
export function eventAction(state: ActionsState, e: SecurityEvent): AlertAction | null {
  if (e.severity === 'ok') return null
  // identifiant posé par l'agent : backup-<id>-<date> (agent/internal/home/module.go)
  const job = e.kind === 'backup' ? /^backup-(.+)-\d+$/.exec(e.id) : null
  if (job) return { kind: 'backup', target: job[1] }
  return ipAction(state, e.sourceIp)
}

/** Au plus un bouton par cible dans une liste : 14 échecs de la même adresse = un seul « Bloquer » */
export function eventActions(state: ActionsState, events: SecurityEvent[]): Map<string, AlertAction> {
  const seen = new Set<string>()
  const out = new Map<string, AlertAction>()
  for (const e of events) {
    const a = eventAction(state, e)
    if (!a || seen.has(`${a.kind} ${a.target}`)) continue
    seen.add(`${a.kind} ${a.target}`)
    out.set(e.id, a)
  }
  return out
}

const browsers = /^(chrome|msedge|brave|firefox|opera|vivaldi)(\.exe)?$/i

export interface ActionText {
  /** texte du bouton dans la liste */
  button: string
  title: string
  /** ce qui va se passer */
  body: string
  /** à savoir avant de dire oui */
  warning?: string
  confirm: string
}

export function describe(a: AlertAction): ActionText {
  const name = a.name ?? a.target
  switch (a.kind) {
    case 'block':
      return {
        button: 'Bloquer', title: 'Bloquer cette adresse ?', confirm: 'Bloquer',
        body: `Ton PC n’échangera plus rien avec ${a.target}. Tu pourras la débloquer quand tu veux depuis HUNE Security.`,
        warning: isLocalIp(a.target) ? 'C’est un appareil de chez toi (téléphone, télé, autre PC…). Vérifie lequel avant de le bloquer.' : undefined,
      }
    case 'unblock':
      return { button: 'Débloquer', title: 'Débloquer cette adresse ?', confirm: 'Débloquer', body: `${a.target} pourra de nouveau communiquer avec ton PC.` }
    case 'close':
      return {
        button: `Fermer ${name}`, title: `Fermer ${name} ?`, confirm: 'Fermer',
        body: 'Le programme s’arrête tout de suite. Tu pourras le rouvrir normalement.',
        warning: `Ce qui n’est pas enregistré dedans sera perdu.${browsers.test(a.target) ? ' Si Hune est ouvert dedans, sa fenêtre se fermera aussi : rouvre-la avec l’icône près de l’horloge.' : ''}`,
      }
    case 'start-service':
      return { button: 'Relancer', title: `Relancer « ${name} » ?`, confirm: 'Relancer', body: 'Ce service tourne en arrière-plan. Hune va le remettre en marche.' }
    case 'stop-service':
      return {
        button: 'Arrêter', title: `Arrêter « ${name} » ?`, confirm: 'Arrêter',
        body: 'Il permet d’accéder à ton PC à distance. Si tu ne t’en sers pas, mieux vaut l’arrêter. Il peut revenir au prochain démarrage.',
        warning: 'Si tu utilises ton PC à distance en ce moment, tu seras déconnecté.',
      }
    case 'firewall-on':
      return { button: 'Réactiver', title: 'Réactiver le pare-feu ?', confirm: 'Réactiver', body: 'Le pare-feu filtre ce qui peut entrer sur ton PC. Il est conseillé de le laisser allumé.' }
    case 'open-defender':
      return { button: 'Ouvrir Sécurité Windows', title: 'Ouvrir Sécurité Windows ?', confirm: 'Ouvrir', body: 'Windows ne laisse aucun programme toucher à son antivirus. L’application Sécurité Windows va s’ouvrir : c’est là que tu peux le régler.' }
    case 'backup':
      return { button: 'Relancer', title: `Relancer la sauvegarde${a.name ? ` « ${a.name} »` : ''} ?`, confirm: 'Relancer', body: 'Hune refait la copie maintenant, en arrière-plan. Si elle va sur une clé ou un disque USB, vérifie d’abord qu’il est branché.' }
  }
}

/** Ces actions touchent au système : Windows peut demander ton accord */
export const needsAdmin = (k: ActionKind) => !['close', 'open-defender', 'backup'].includes(k)

/** Phrase sur l'accord de Windows, selon les droits de l'agent */
export function rightsNote(a: AlertAction, state: ActionsState): string | null {
  if (!needsAdmin(a.kind) || state.rights === 'full') return null
  return state.rights === 'ask'
    ? 'Une fenêtre Windows va s’ouvrir sur ton PC pour demander ton accord : réponds Oui.'
    : 'Hune n’a pas les droits administrateur sur cette machine : l’action risque d’être refusée.'
}
