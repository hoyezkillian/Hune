// Petits calculs de la page Scènes OBS (testés dans scenes.test.ts).
import type { ObsCrop, ObsDecor, ObsItem, ObsKind, ObsPlace, ObsRect } from '../../core/types'

export const kindLabels: Record<ObsKind, string> = {
  screen: 'Écran', game: 'Jeu', window: 'Fenêtre', webcam: 'Webcam', chat: 'Chat', challenge: 'Défi', text: 'Texte', image: 'Image', web: 'Page web',
  color: 'Fond', media: 'Vidéo', audio: 'Son', scene: 'Autre scène', group: 'Groupe', other: 'Élément',
}

/** Ce qu'on peut ajouter, avec une explication pour chaque choix */
export const addHelp: Partial<Record<ObsKind, string>> = {
  screen: 'tout ce qui s’affiche sur un écran',
  game: 'le jeu en plein écran, sans le reste du bureau',
  window: 'un seul logiciel',
  webcam: 'ta caméra',
  chat: 'ton chat Twitch, visible par tes viewers',
  challenge: 'ton défi : jeux, boss, morts, chrono',
  text: 'un message à l’écran',
  image: 'un logo ou un fond',
  web: 'alertes, widget Twitch',
}

/** Couleurs proposées pour un texte */
export const textColors = [
  { value: '#ffffff', label: 'Blanc' },
  { value: '#000000', label: 'Noir' },
  { value: '#ffd400', label: 'Jaune' },
  { value: '#ff4d4d', label: 'Rouge' },
  { value: '#ff7ac6', label: 'Rose' },
  { value: '#a970ff', label: 'Violet' },
  { value: '#4da3ff', label: 'Bleu' },
  { value: '#5ee07a', label: 'Vert' },
]

export const templates = [
  { id: 'game', label: 'Jeu + webcam', help: 'le jeu, et toi dans un coin' },
  { id: 'stream', label: 'Jeu + webcam + chat', help: 'ton chat à droite, visible par tes viewers' },
  { id: 'screen', label: 'Écran + webcam', help: 'ton écran principal, et toi dans un coin' },
  { id: 'chat', label: 'Discussion', help: 'ta webcam en grand' },
  { id: 'soon', label: 'Ça commence', help: 'un message d’attente' },
  { id: 'pause', label: 'Pause', help: 'un message « je reviens »' },
  { id: 'end', label: 'Fin', help: 'un message de fin' },
  { id: 'empty', label: 'Vide', help: 'tu ajoutes ce que tu veux' },
] as const

const S = 0.26, M = 0.02
/** Places toutes faites */
export const places: { id: string; label: string; rect: ObsRect }[] = [
  { id: 'full', label: 'Plein écran', rect: { x: 0, y: 0, w: 1, h: 1 } },
  { id: 'nw', label: 'En haut à gauche', rect: { x: M, y: M, w: S, h: S } },
  { id: 'ne', label: 'En haut à droite', rect: { x: 1 - S - M, y: M, w: S, h: S } },
  { id: 'sw', label: 'En bas à gauche', rect: { x: M, y: 1 - S - M, w: S, h: S } },
  { id: 'se', label: 'En bas à droite', rect: { x: 1 - S - M, y: 1 - S - M, w: S, h: S } },
  { id: 'left', label: 'Moitié gauche', rect: { x: 0, y: 0, w: 0.5, h: 1 } },
  { id: 'right', label: 'Moitié droite', rect: { x: 0.5, y: 0, w: 0.5, h: 1 } },
]

/** Le chat est plus haut que large : ses propres places */
export const chatPlaces: typeof places = [
  { id: 'cl', label: 'Colonne à gauche', rect: { x: M, y: 0.04, w: S, h: 0.92 } },
  { id: 'cr', label: 'Colonne à droite', rect: { x: 1 - S - M, y: 0.04, w: S, h: 0.92 } },
  { id: 'cnw', label: 'En haut à gauche', rect: { x: M, y: 0.04, w: S, h: 0.45 } },
  { id: 'cne', label: 'En haut à droite', rect: { x: 1 - S - M, y: 0.04, w: S, h: 0.45 } },
  { id: 'csw', label: 'En bas à gauche', rect: { x: M, y: 0.51, w: S, h: 0.45 } },
  { id: 'cse', label: 'En bas à droite', rect: { x: 1 - S - M, y: 0.51, w: S, h: 0.45 } },
  { id: 'ct', label: 'Bande en haut', rect: { x: M, y: 0.04, w: 1 - 2 * M, h: 0.2 } },
  { id: 'cb', label: 'Bande en bas', rect: { x: M, y: 0.76, w: 1 - 2 * M, h: 0.2 } },
]

/** Le défi est plus large que haut */
export const challengePlaces: typeof places = [
  { id: 'dnw', label: 'En haut à gauche', rect: { x: M, y: 0.04, w: 0.4, h: 0.36 } },
  { id: 'dne', label: 'En haut à droite', rect: { x: 0.58, y: 0.04, w: 0.4, h: 0.36 } },
  { id: 'dsw', label: 'En bas à gauche', rect: { x: M, y: 0.6, w: 0.4, h: 0.36 } },
  { id: 'dse', label: 'En bas à droite', rect: { x: 0.58, y: 0.6, w: 0.4, h: 0.36 } },
  { id: 'dc', label: 'Au centre', rect: { x: 0.15, y: 0.18, w: 0.7, h: 0.64 } },
]

/** Une page dessinée par Hune : elle remplit son cadre, rien n'est coupé ni étiré. */
export const isPage = (i: ObsItem) => i.kind === 'chat' || i.kind === 'challenge'

export const noDecor: ObsDecor = { border: 0, color: '#ffffff', radius: 0, fade: 0, opacity: 100 }

/** Le plus grand carré au milieu de ce qu'on voit, à la même hauteur : la base d'une webcam ronde. */
export function squarePlace(i: ObsItem, canvas: number): ObsPlace | null {
  const { rect: r, crop: c, ratio } = i
  if (!r || !ratio) return null
  const [cw, ch] = [1 - c.l - c.r, 1 - c.t - c.b]
  const [lostW, lostH] = ratio > 1 ? [cw * (1 - 1 / ratio), 0] : [0, ch * (1 - ratio)]
  const h = Math.min(r.h, r.w * canvas), w = h / canvas
  return {
    rect: { x: round(r.x + (r.w - w) / 2), y: round(r.y + (r.h - h) / 2), w: round(w), h: round(h) },
    crop: { l: round(c.l + lostW / 2), t: round(c.t + lostH / 2), r: round(c.r + lostW / 2), b: round(c.b + lostH / 2) }, stretch: false,
  }
}

export const noCrop: ObsCrop = { l: 0, t: 0, r: 0, b: 0 }

export type Corner = 'nw' | 'ne' | 'sw' | 'se'
export type Side = 'n' | 's' | 'w' | 'e'
export const sides: Side[] = ['n', 's', 'w', 'e']
/** Ce que fait un côté qu'on tire : couper l'image, comme sur Canva, ou l'étirer */
export type SideMode = 'crop' | 'stretch'
/** Un texte coupé ne se lit plus : on l'étire. Une image déjà étirée continue de l'être. */
export const sideMode = (i: ObsItem): SideMode => (i.stretched || i.kind === 'text' ? 'stretch' : 'crop')
const round = (v: number) => Math.round(v * 10000) / 10000

/** Aimante une valeur sur une cible proche */
const snap = (v: number, targets: number[], tolerance = 0.012) => targets.find((t) => Math.abs(v - t) < tolerance) ?? v

/** Déplace un cadre (dx, dy en fractions) ; il se colle aux bords et au centre, et reste attrapable. */
export function moveRect(r: ObsRect, dx: number, dy: number): ObsRect {
  const axis = (pos: number, size: number) => {
    const p = snap(pos, [0, 1 - size, (1 - size) / 2])
    return round(Math.min(1 - 0.05, Math.max(0.05 - size, p)))
  }
  return { ...r, x: axis(r.x + dx, r.w), y: axis(r.y + dy, r.h) }
}

/** Agrandit un cadre par un coin sans déformer l'image ; le coin opposé ne bouge pas. */
export function resizeRect(r: ObsRect, corner: Corner, px: number, py: number): ObsRect {
  const left = corner.endsWith('w'), top = corner.startsWith('n')
  const ax = left ? r.x + r.w : r.x, ay = top ? r.y + r.h : r.y
  const reach = (p: number, a: number, before: boolean) => Math.max(0, before ? a - snap(p, [0]) : snap(p, [1]) - a)
  const k = Math.min(20, Math.max(reach(px, ax, left) / r.w, reach(py, ay, top) / r.h, 0.05 / Math.min(r.w, r.h)))
  const w = r.w * k, h = r.h * k
  return { x: round(left ? ax - w : ax), y: round(top ? ay - h : ay), w: round(w), h: round(h) }
}

/** Tire un seul côté : le côté d'en face ne bouge pas, et rien n'est déformé dans l'autre sens. */
export function dragSide(r: ObsRect, side: Side, p: number): ObsRect {
  const across = side === 'w' || side === 'e'
  const start = across ? r.x : r.y, end = start + (across ? r.w : r.h)
  const at = snap(p, [0, 0.5, 1])
  const from = side === 'w' || side === 'n' ? Math.min(at, end - 0.03) : start
  const to = side === 'w' || side === 'n' ? end : Math.max(at, start + 0.03)
  return across ? { ...r, x: round(from), w: round(to - from) } : { ...r, y: round(from), h: round(to - from) }
}

/**
 * Un côté tiré sans déformer. Vers l'intérieur, il coupe l'image. Vers l'extérieur, il rend ce qui
 * était coupé ; au-delà, l'image grandit pour remplir le cadre, et l'autre sens est coupé au milieu.
 */
export function cropSide(r: ObsRect, crop: ObsCrop, side: Side, p: number): ObsPlace {
  const next = dragSide(r, side, p)
  const across = side === 'w' || side === 'e'
  // L'image entière, coupes comprises, à sa place sur la scène, dans le sens où on tire.
  const [size, pos, cutA, cutB] = across ? [r.w, r.x, crop.l, crop.r] : [r.h, r.y, crop.t, crop.b]
  const whole = size / (1 - cutA - cutB), begin = pos - cutA * whole
  const [n, nPos] = across ? [next.w, next.x] : [next.h, next.y]
  const first = side === 'w' || side === 'n'
  let a = first ? (nPos - begin) / whole : cutA, b = first ? cutB : (begin + whole - nPos - n) / whole
  let zoom = 1
  if (first ? a < 0 : b < 0) { // plus rien à rendre : l'image grandit
    const kept = first ? 1 - cutB : 1 - cutA
    zoom = n / (kept * whole)
    if (first) a = 0; else b = 0
  }
  const [c, d] = across ? [crop.t, crop.b] : [crop.l, crop.r]
  const lost = (1 - c - d) * (1 - 1 / zoom) / 2 // l'autre sens dépasse du cadre : coupé des deux côtés
  const [c2, d2] = [c + lost, d + lost]
  const cut = across ? { l: a, r: b, t: c2, b: d2 } : { l: c2, r: d2, t: a, b }
  return { rect: next, crop: { l: round(cut.l), t: round(cut.t), r: round(cut.r), b: round(cut.b) }, stretch: false }
}

/** Remet l'image entière et bien proportionnée, au même endroit et à peu près à la même taille. */
export function wholeImage(i: ObsItem, canvas: number): ObsPlace | null {
  const { rect: r, crop: c } = i
  if (!r || !i.ratio) return null
  const ratio = (i.ratio * (1 - c.t - c.b)) / (1 - c.l - c.r) / canvas // largeur / hauteur, en fractions de la scène
  const w = Math.min(1, ratio, Math.sqrt(r.w * r.h * ratio)), h = w / ratio
  const stay = (mid: number, size: number) => round(Math.min(1 - size, Math.max(0, mid - size / 2)))
  return { rect: { x: stay(r.x + r.w / 2, w), y: stay(r.y + r.h / 2, h), w: round(w), h: round(h) }, crop: noCrop, stretch: false }
}

export const isCut = (c: ObsCrop) => c.l + c.t + c.r + c.b > 0.004

/** Plan des écrans du bureau, en pourcentages, pour les dessiner côte à côte comme dans Windows */
export function screenMap(screens: ObsRect[]) {
  const x0 = Math.min(...screens.map((s) => s.x)), y0 = Math.min(...screens.map((s) => s.y))
  const w = Math.max(...screens.map((s) => s.x + s.w)) - x0, h = Math.max(...screens.map((s) => s.y + s.h)) - y0
  return { ratio: w / h, boxes: screens.map((s) => ({ left: ((s.x - x0) / w) * 100, top: ((s.y - y0) / h) * 100, width: (s.w / w) * 100, height: (s.h / h) * 100 })) }
}
