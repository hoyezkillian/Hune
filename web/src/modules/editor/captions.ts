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

// « Coller mon texte » : on garde le texte exact écrit par la personne (son script) et on
// prend chez Whisper seulement l'heure de chaque mot. Les mots des deux côtés sont mis en
// face par la plus longue suite commune (comme un « diff ») ; un mot du script que Whisper
// n'a pas entendu prend une heure entre ses voisins.

const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '')

/** Met le script sur les heures des mots de Whisper et refait les lignes (un retour à la ligne force une nouvelle ligne). */
export function alignScript(captions: EditorCaption[], script: string): EditorCaption[] {
  const heard = captions.flatMap((c) => (c.words.length ? c.words : [{ start: c.start, end: c.end, text: c.text }]))
  const lines = script.split(/\n+/).map((l) => l.split(/\s+/).filter(Boolean)).filter((l) => l.length)
  const mine = lines.flatMap((l, li) => l.map((text, k) => ({ text, newLine: k === 0 && li > 0 })))
  if (!heard.length || !mine.length) return captions
  const a = mine.map((w) => norm(w.text)), b = heard.map((w) => norm(w.text))
  const n = a.length, m = b.length
  // Table de la plus longue suite commune, remplie depuis la fin.
  const L = new Uint32Array((n + 1) * (m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i * (m + 1) + j] = a[i] && a[i] === b[j] ? L[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(L[(i + 1) * (m + 1) + j], L[i * (m + 1) + j + 1])
    }
  }
  const match: (number | null)[] = new Array(n).fill(null)
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] && a[i] === b[j]) { match[i++] = j++ } else if (L[(i + 1) * (m + 1) + j] >= L[i * (m + 1) + j + 1]) i++
    else j++
  }
  // Heures : celles de Whisper pour les mots reconnus, réparties entre les voisins pour les autres.
  const words = mine.map((w) => ({ ...w, start: NaN, end: NaN }))
  match.forEach((j, i) => { if (j !== null) { words[i].start = heard[j].start; words[i].end = heard[j].end } })
  for (let i = 0; i < n;) {
    if (!Number.isNaN(words[i].start)) { i++; continue }
    let k = i
    while (k < n && Number.isNaN(words[k].start)) k++
    const from = i > 0 ? words[i - 1].end : heard[0].start
    const to = k < n ? words[k].start : heard[m - 1].end
    const step = Math.max(0.05, (to - from) / (k - i))
    for (let x = i; x < k; x++) { words[x].start = from + (x - i) * step; words[x].end = from + (x - i + 1) * step }
    i = k
  }
  return groupWords(words)
}

/** Regroupe des mots en lignes de sous-titres, comme groupLines de captions.go. */
export function groupWords(words: { text: string; start: number; end: number; newLine?: boolean }[]): EditorCaption[] {
  const out: EditorCaption[] = []
  let cur: typeof words = []
  const flush = () => {
    if (!cur.length) return
    out.push({ start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.text).join(' '), words: cur.map(({ text, start, end }) => ({ text, start, end })) })
    cur = []
  }
  for (const w of words) {
    const last = cur[cur.length - 1]
    if (last) {
      const chars = cur.reduce((s, x) => s + x.text.length + 1, 0) + w.text.length
      if (w.newLine || w.start - last.end > 0.7 || chars > 34 || w.end - cur[0].start > 3.5) flush()
    }
    cur.push(w)
    if (/[.!?…]["»”]?$/.test(w.text)) flush()
  }
  flush()
  return out
}
