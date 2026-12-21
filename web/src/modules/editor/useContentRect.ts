// Où l'image est vraiment dessinée dans le lecteur, pour y poser les aperçus.
import { useEffect, useState, type RefObject } from 'react'
import type { EditorRect } from '../../core/types'
import { formatRatio, isFramed } from './segments'

export interface Rect { left: number; top: number; width: number; height: number }

/** Zone où l'image est vraiment dessinée dans l'élément (la vidéo garde ses proportions). */
export function useContentRect(ref: RefObject<HTMLElement | null>) {
  const [rect, setRect] = useState<Rect | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight
      const v = el as HTMLVideoElement
      const ratio = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9
      const cw = Math.min(w, h * ratio), ch = cw / ratio
      setRect({ left: el.offsetLeft + (w - cw) / 2, top: el.offsetTop + (h - ch) / 2, width: cw, height: ch })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('loadedmetadata', measure)
    return () => { ro.disconnect(); el.removeEventListener('loadedmetadata', measure) }
  }, [ref])
  return rect
}

/**
 * Le cadre de l'image finale dans l'image d'origine : le cadre placé à la main (crop, en
 * fractions), sinon le milieu pour 9:16, 1:1 et 4:5, sinon l'image entière.
 */
export function subRect(r: Rect, format: string, crop?: EditorRect | null): Rect {
  if (crop) return { left: r.left + crop.x * r.width, top: r.top + crop.y * r.height, width: crop.w * r.width, height: crop.h * r.height }
  if (!isFramed(format)) return r
  const ratio = formatRatio(format)
  const w = Math.min(r.width, r.height * ratio), h = w / ratio
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h }
}

/**
 * Remet un cadre à la forme du format (ratio = largeur / hauteur de l'image finale) dans une
 * image d'origine de proportions src, en gardant son centre et sa hauteur autant que possible.
 */
export function fitCrop(c: EditorRect | null | undefined, ratio: number, src: number): EditorRect {
  const base = c ?? { x: 0, y: 0, w: 1, h: 1 }
  let h = Math.min(1, Math.max(0.1, base.h)), w = (h * ratio) / src
  if (w > 1) { w = 1; h = src / ratio }
  const cx = base.x + base.w / 2, cy = base.y + base.h / 2
  const x = Math.min(1 - w, Math.max(0, cx - w / 2)), y = Math.min(1 - h, Math.max(0, cy - h / 2))
  const r4 = (v: number) => Math.round(v * 10000) / 10000
  return { x: r4(x), y: r4(y), w: r4(w), h: r4(h) }
}
