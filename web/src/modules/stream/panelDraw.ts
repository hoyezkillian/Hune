// Le panneau de défi dans Hune : le même dessin que la page lue par OBS, avec les mots de Hune.
import { clockText, drawPanel, face, type Measure } from '../../../../agent/internal/challenge/draw.js'
import type { Challenge, ChallengeFont } from '../../core/types'

export { clockText }
export const fontFace = (f: ChallengeFont) => face(f)

let pen: CanvasRenderingContext2D | null = null
const measure: Measure = (text, font, weight) => {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return text.length * 55
  pen.font = [weight, '100px', font].join(' ')
  return pen.measureText(text).width
}

export function drawChallengePanel(c: Challenge, width: number, height: number, options: { picture?: string; cover?: (g: { image: string }) => string; clip?: string } = {}, rule = measure) {
  const words = {
    title: 'Mon défi', attempt: 'Tentative', last: 'Dernier boss battu', lastOther: 'Dernier', none: 'Aucun pour le moment',
    games: 'jeux terminés', todo: 'à jouer', now: 'en cours', done: 'terminé', total: 'Total',
  }
  const hour = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return drawPanel(c, width, height, words, rule, { ...options, hour })
}
