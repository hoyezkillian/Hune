// « À quoi je joue ce soir ? » : choix du jeu selon le temps disponible.
// Logique séparée de l'affichage pour être testée (tonight.test.ts).
import type { Game, Goal } from '../../core/types'

/** Temps disponible, en minutes. 240 = toute la soirée. */
export const TIMES = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 120, label: '2 h' },
  { minutes: 240, label: 'Toute la soirée' },
] as const

export interface Suggestion {
  game: Game
  /** Phrases simples qui expliquent le choix, la plus utile d'abord */
  reasons: string[]
}

const DAY = 86_400_000
/** Durée supposée quand on ne sait rien du jeu */
const DEFAULT_MINUTES = 60

/** Petit hasard stable sur la journée : la proposition change chaque soir, pas à chaque clic. */
function dailyLuck(appId: number, now: Date) {
  let h = appId ^ (now.getFullYear() * 372 + now.getMonth() * 31 + now.getDate())
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  return ((h ^ (h >>> 16)) >>> 0) % 12
}

const playable = (g: Game) => g.appId > 0 && g.appId !== 480 && !g.notAGame && !/^Jeu \d+$/.test(g.name)

/** Les jeux à proposer, du meilleur choix au moins bon. */
export function suggest(library: Game[], goals: Goal[], minutes: number, now: Date, hidden: ReadonlySet<number> = new Set()): Suggestion[] {
  const evening = minutes >= 240
  const scored: (Suggestion & { score: number })[] = []
  for (const game of library) {
    if (!playable(game) || hidden.has(game.appId)) continue
    // Moins de 2 h devant soi : pas le temps de télécharger un jeu
    if (!game.installed && minutes < 120) continue

    const reasons: string[] = []
    let score = dailyLuck(game.appId, now)

    const need = game.typicalMinutes || DEFAULT_MINUTES
    if (need <= minutes) score += 30
    else if (need <= minutes * 1.5) score += 5
    else score -= 25 * Math.log2(need / minutes) // plus le jeu déborde, moins il convient
    if (evening && need >= 90) score += 10

    const goal = goals.find((g) => g.appId === game.appId && !g.done)
    if (goal) {
      score += 15
      reasons.push(`Ton objectif : ${goal.title}`)
    }

    const days = game.lastPlayed ? Math.floor((now.getTime() - Date.parse(game.lastPlayed)) / DAY) : null
    if (game.playtimeMinutes < 60) {
      score += 10
      reasons.push(game.playtimeMinutes === 0 ? 'Tu ne l’as jamais lancé' : 'Tu l’as à peine essayé')
    } else if (days !== null && days <= 14) {
      score += 12
      reasons.push('Tu y joues en ce moment')
    } else if (days !== null && days >= 60) {
      score += 10
      reasons.push(days >= 365 ? 'Pas lancé depuis plus d’un an' : `Pas lancé depuis ${Math.floor(days / 30)} mois`)
    }

    if (game.typicalFrom === 'sessions') reasons.push(`Tes parties durent environ ${roundMinutes(game.typicalMinutes)}`)
    else if (game.typicalMinutes > 0 && game.typicalMinutes <= 30) reasons.push('Se joue en parties courtes')
    else if (game.typicalMinutes >= 90) reasons.push('Un jeu où prendre son temps')

    if (game.installed) score += 25
    else reasons.push('À installer avant de jouer')

    score += Math.min(8, Math.log2(1 + game.playtimeMinutes / 60)) // un jeu qu'on aime
    scored.push({ game, reasons, score })
  }
  return scored.sort((a, b) => b.score - a.score || a.game.appId - b.game.appId).map(({ game, reasons }) => ({ game, reasons }))
}

/** 47 → "45 min", 98 → "1 h 40" */
export function roundMinutes(m: number) {
  const r = Math.max(5, m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10)
  const h = Math.floor(r / 60)
  return h === 0 ? `${r} min` : r % 60 === 0 ? `${h} h` : `${h} h ${String(r % 60).padStart(2, '0')}`
}

export const euros = (cents: number) => (cents === 0 ? 'Gratuit' : (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }))

/** Fin de la promo : "dernier jour", "encore 3 jours", ou rien si c'est loin ou inconnu */
export function dealEnd(iso: string | null, now: Date) {
  if (!iso) return ''
  const days = Math.ceil((Date.parse(iso) - now.getTime()) / DAY)
  return days <= 0 ? '' : days === 1 ? 'dernier jour' : days <= 14 ? `encore ${days} jours` : ''
}

// ── Choix gardés dans le navigateur ──

const TIME_KEY = 'hune-tonight-minutes'
const HIDDEN_KEY = 'hune-tonight-hidden'

export function loadTime(): number {
  try {
    const n = Number(localStorage.getItem(TIME_KEY))
    return TIMES.some((t) => t.minutes === n) ? n : 60
  } catch {
    return 60
  }
}

export function loadHidden(): Set<number> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
    return new Set(Array.isArray(list) ? list.filter((x): x is number => typeof x === 'number') : [])
  } catch {
    return new Set()
  }
}

const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* navigation privée : le choix vaut pour cette visite seulement */
  }
}
export const saveTime = (minutes: number) => store(TIME_KEY, String(minutes))
export const saveHidden = (hidden: ReadonlySet<number>) => store(HIDDEN_KEY, JSON.stringify([...hidden]))
