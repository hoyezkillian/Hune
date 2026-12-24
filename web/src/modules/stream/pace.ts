// Rythme de l'aperçu animé d'OBS : fluide quand le PC suit, plus léger quand il peine.
// Chaque image coûte un peu à OBS et au navigateur ; on mesure ce temps et on s'y adapte.

const widths = [960, 720, 480]
const retryAfter = 30_000 // avant de réessayer une image plus grande

export interface Pace {
  /** Temps moyen d'une image, en ms (0 : pas encore mesuré) */
  cost: number
  /** Largeur demandée à OBS */
  width: number
  /** Temps voulu entre deux images, en ms */
  every: number
  /** Dernier changement de taille */
  changed: number
}

export const firstPace: Pace = { cost: 0, width: widths[0], every: 33, changed: 0 }

/** Après une image qui a pris `spent` ms : à quel rythme et dans quelle taille demander les suivantes ? */
export function afterFrame(p: Pace, spent: number, now: number, obs: { streaming: boolean; busy: boolean }): Pace {
  let { width, changed } = p
  let cost = p.cost ? p.cost * 0.85 + spent * 0.15 : spent
  const size = widths.indexOf(width)
  // Trop lent pour 25 images par seconde : une image plus petite, plutôt qu'un aperçu saccadé.
  if (cost > 20 && size < widths.length - 1 && now - changed > 1_000) {
    width = widths[size + 1]
    changed = now
    cost *= (width / widths[size]) ** 2
  } else if (cost < 8 && size > 0 && now - changed > retryAfter) {
    width = widths[size - 1]
    changed = now
  }
  // 30 images par seconde, 15 en live (le jeu et l'encodage passent avant), 5 si OBS peine.
  const fps = obs.busy ? 5 : obs.streaming ? 15 : 30
  // L'aperçu ne travaille jamais plus de la moitié du temps.
  return { cost, width, changed, every: Math.max(1000 / fps, cost * 2) }
}
