// Logique de l'éditeur, sans React (testée dans segments.test.ts).
import type { EditorSegment } from '../../core/types'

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
