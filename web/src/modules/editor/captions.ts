// Sous-titres : styles proposés, lecture de l'instant courant, sous-titres de démonstration.
import type { EditorCaption, EditorCaptionStyle, EditorSegment } from '../../core/types'

export const CAPTION_PRESETS: { label: string; hint: string; style: EditorCaptionStyle }[] = [
  { label: 'Karaoké', hint: 'le mot dit s’allume, façon TikTok', style: { font: 'montserrat', size: 'l', color: '#ffffff', highlight: '#ffd400', style: 'outline', pos: 'middle', mode: 'karaoke' } },
  { label: 'Un mot à la fois', hint: 'gros, au centre, très dynamique', style: { font: 'bangers', size: 'xl', color: '#ffffff', highlight: '#ffd400', style: 'outline', pos: 'middle', mode: 'word' } },
  { label: 'Classique', hint: 'la phrase en bas, comme à la télé', style: { font: 'poppins', size: 'm', color: '#ffffff', highlight: '#ffd400', style: 'outline', pos: 'bottom', mode: 'line' } },
  { label: 'Sobre', hint: 'petit, sur fond sombre', style: { font: 'poppins', size: 's', color: '#ffffff', highlight: '#ffd400', style: 'box', pos: 'bottom', mode: 'line' } },
]
export const DEFAULT_CAPTION_STYLE = CAPTION_PRESETS[0].style

export const MODES = [
  { id: 'karaoke', label: 'Mot surligné' },
  { id: 'word', label: 'Un mot à la fois' },
  { id: 'line', label: 'Phrase entière' },
] as const

export const CAPTION_POS = [
  { id: 'top', label: 'Haut' },
  { id: 'middle', label: 'Milieu' },
  { id: 'bottom', label: 'Bas' },
] as const

export const MODELS = [
  { id: 'fast', label: 'Rapide', hint: '142 Mo' },
  { id: 'precise', label: 'Précis', hint: '466 Mo' },
  { id: 'best', label: 'Très précis', hint: '547 Mo, plus lent' },
] as const

export const LANGUAGES = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'Anglais' },
  { id: 'auto', label: 'Détecter tout seul' },
] as const

/** La ligne affichée à cet instant, et le numéro du mot en train d'être dit (-1 si aucun). */
export function captionAt(list: EditorCaption[], time: number): { cap: EditorCaption; word: number } | null {
  const cap = list.find((c) => time >= c.start && time < c.end)
  if (!cap) return null
  let word = -1
  cap.words.forEach((w, i) => { if (time >= w.start) word = i })
  return { cap, word }
}

/** Corrige le texte d'une ligne : les heures des mots ne collent plus, la ligne s'affiche d'un bloc. */
export const editCaption = (c: EditorCaption, text: string): EditorCaption => ({ ...c, text, words: [] })

/** Démo : de faux sous-titres posés sur le premier morceau, pour essayer les styles. */
export function demoCaptions(segs: EditorSegment[]): EditorCaption[] {
  const phrases = ['Allez on y retourne', 'Elle est à deux coups', 'NON mais c’est pas possible', 'Malenia tombe enfin !']
  const s = segs[0] ?? { start: 0, end: 12 }
  const out: EditorCaption[] = []
  let t = s.start + 0.3
  for (const p of phrases) {
    const words = p.split(' ').map((w) => { const x = { start: t, end: t + 0.38, text: w }; t += 0.42; return x })
    out.push({ start: words[0].start, end: words[words.length - 1].end + 0.2, text: p, words })
    t += 0.5
    if (t > s.end) break
  }
  return out
}
