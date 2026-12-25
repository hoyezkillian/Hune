// Logique de l'éditeur, sans React (testée dans segments.test.ts).
import { mark } from '../../core/format'
import type { ClipIdea, ClipKind, EditorSegment, EditorText } from '../../core/types'

/** 3723.4 → « 1:02:03 », 65 → « 1:05 » */
export function fmtTime(s: number): string {
  const t = Math.max(0, Math.floor(s))
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** Ajoute un morceau (début et fin remis dans l'ordre), refuse ceux de moins de 0,2 s. */
export function addSegment(list: EditorSegment[], a: number, b: number): EditorSegment[] {
  const start = Math.max(0, Math.min(a, b)), end = Math.max(a, b)
  if (end - start < 0.2) return list
  return [...list, { start: round(start), end: round(end) }]
}

const round = (x: number) => Math.round(x * 100) / 100

/** Durée totale du montage */
export const total = (list: EditorSegment[]) => list.reduce((s, x) => s + (x.end - x.start), 0)

/** Monte (dir = -1) ou descend (dir = 1) un morceau dans l'ordre du montage */
export function move(list: EditorSegment[], i: number, dir: -1 | 1): EditorSegment[] {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

/** Morceaux rangés dans l'ordre de la vidéo (bouton « Remettre dans l'ordre ») */
export const sorted = (list: EditorSegment[]) => [...list].sort((a, b) => a.start - b.start)

/** Nom de fichier proposé à partir du titre de la VOD */
export const defaultName = (title: string) => `${title.trim().slice(0, 60) || 'Montage'} (montage)`

/** Qualités proposées pour « Télécharger », avec un débit moyen de Twitch (Mbit/s) pour estimer la taille. */
export const QUALITIES = [
  { id: 'source', label: 'Originale', hint: 'comme en live', mbps: 6.5 },
  { id: '1080', label: '1080p', hint: 'Full HD', mbps: 6 },
  { id: '720', label: '720p', hint: 'compromis', mbps: 3 },
  { id: '480', label: '480p', hint: 'léger', mbps: 1.3 },
] as const
export type Quality = (typeof QUALITIES)[number]['id']

/** Taille approximative d'une VOD de `seconds` secondes : « ≈ 2,6 Go », « ≈ 540 Mo » */
export function estimateSize(seconds: number, mbps: number): string {
  const mb = (seconds * mbps) / 8
  return mb >= 1000 ? `≈ ${(mb / 1024).toFixed(1).replace('.', ',')} Go` : `≈ ${Math.max(1, Math.round(mb / 10) * 10)} Mo`
}

/** Le texte apparaît-il dans le montage ? (il doit toucher au moins un morceau gardé) */
export const textShown = (t: EditorText, list: EditorSegment[]) =>
  t.always || list.some((s) => Math.min(t.end, s.end) - Math.max(t.start, s.start) >= 0.05)

/** Le texte est-il à l'écran à ce moment de la vidéo d'origine ? */
export const textAt = (t: EditorText, time: number) => t.always || (time >= t.start && time < t.end)

/** Transitions proposées entre les morceaux (même liste côté agent : transition.go). */
export const TRANSITIONS = [
  { id: 'none', label: 'Coupe nette' },
  { id: 'fade', label: 'Fondu' },
  { id: 'black', label: 'Noir' },
  { id: 'white', label: 'Flash' },
  { id: 'slide', label: 'Glissé' },
  { id: 'wipe', label: 'Balayage' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'circle', label: 'Cercle' },
  { id: 'pixel', label: 'Pixels' },
] as const
export const SPEEDS = [
  { label: 'Rapide', s: 0.3 },
  { label: 'Normale', s: 0.6 },
  { label: 'Lente', s: 1 },
] as const

/** Durée de la transition réellement appliquée (raccourcie si un morceau est trop court, comme l'agent). */
export function transitionLength(list: EditorSegment[], kind: string, wanted: number): number {
  if (kind === 'none' || list.length < 2) return 0
  return Math.max(0, list.reduce((d, s) => Math.min(d, (s.end - s.start) / 2.5), wanted))
}

/** Durée du montage final : chaque raccord fait chevaucher deux morceaux. */
export const montageLength = (list: EditorSegment[], kind: string, wanted: number) =>
  total(list) - Math.max(0, list.length - 1) * transitionLength(list, kind, wanted)

/** Formats de la vidéo finale et cadrages pour passer de l'horizontal au vertical (format.go). */
export const FORMATS = [
  { id: 'landscape', label: '16:9', hint: 'YouTube' },
  { id: 'vertical', label: '9:16', hint: 'TikTok, Shorts, Reels' },
  { id: 'square', label: '1:1', hint: 'Instagram' },
  { id: 'portrait', label: '4:5', hint: 'Instagram, Facebook' },
] as const
/** Largeur / hauteur de l'image finale. */
export const formatRatio = (format: string) => ({ vertical: 9 / 16, square: 1, portrait: 4 / 5 } as Record<string, number>)[format] ?? 16 / 9
/** La vidéo finale n'a pas la forme de la source. */
export const isFramed = (format: string) => format === 'vertical' || format === 'square' || format === 'portrait'
export const REFRAMES = [
  { id: 'manual', label: 'À la main', hint: 'tu places et agrandis le cadre toi-même' },
  { id: 'auto', label: 'Suivi auto', hint: 'l’IA suit l’action' },
  { id: 'facecam', label: 'Jeu + facecam', hint: 'ta caméra en haut, le jeu en bas' },
  { id: 'blur', label: 'Flou derrière', hint: 'toute l’image, fond flouté' },
  { id: 'center', label: 'Centre', hint: 'on garde le milieu' },
] as const

/** Barre de temps d'un clip : une minute avant, une minute après. */
export const clipView = (c: ClipIdea, duration: number) => ({ from: Math.max(0, c.start - 60), to: duration ? Math.min(duration, c.end + 60) : c.end + 60 })

/** Avance ou recule un bord du morceau, qui garde au moins 1 s et reste dans la vidéo. */
export function adjust(s: EditorSegment, side: 'start' | 'end', by: number, duration: number): EditorSegment {
  if (side === 'start') return { ...s, start: round(Math.max(0, Math.min(s.end - 1, s.start + by))) }
  return { ...s, end: round(Math.max(s.start + 1, Math.min(duration || Infinity, s.end + by))) }
}

/** « Clip 2-42-05 - Malenia… » : le moment d'abord, pour ne pas confondre deux clips d'un même live. */
export const clipName = (title: string, start: number) => `Clip ${fmtTime(start).replaceAll(':', '-')} - ${title.trim().slice(0, 50) || 'Live'}`

const KINDS: Record<ClipKind, string> = {
  clip: 'On t’a demandé un clip',
  laugh: 'Fou rire dans le chat',
  hype: 'Le chat est à fond',
  surprise: 'Le chat n’en revient pas',
  busy: 'Le chat s’emballe',
}
export const clipTitle = (c: ClipIdea) => KINDS[c.kind] ?? KINDS.busy
/** Pourquoi ce moment : « 38 messages en 20 s, 7 fois plus que d'habitude » */
export const clipWhy = (c: ClipIdea) => `${c.messages} message${mark(c.messages)} en 20 s${c.ratio >= 2 ? `, ${c.ratio} fois plus que d’habitude` : ''}`

/** Un clip garde son travail à part : l'ouvrir ne touche pas aux morceaux déjà posés sur la vidéo,
 *  et rien n'est perdu si la rediffusion est téléchargée entre-temps. */
export const openedKey = (o: { id: string; clip?: ClipIdea }) => (o.clip ? `clip-${o.clip.id}` : o.id)
