// Où l'image est vraiment dessinée dans le lecteur, pour y poser les aperçus.
import { useEffect, useState, type RefObject } from 'react'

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

/** Le cadre de l'image finale (9:16, 1:1) au milieu de l'image d'origine ; null = image entière. */
export function subRect(r: Rect, format: string): Rect {
  if (format !== 'vertical' && format !== 'square') return r
  const ratio = format === 'vertical' ? 9 / 16 : 1
  const w = Math.min(r.width, r.height * ratio), h = w / ratio
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h }
}
