import { useEffect, useRef, useState } from 'react'
import { isLive, obsFrame, obsShot } from '../../core/api'
import { afterFrame, firstPace } from './pace'

// Page cachée ou autre onglet de HUNE Studio : OBS n'a pas à fabriquer d'images pour rien.
// `el` : l'aperçu lui-même ; sans lui, on regarde si la carte des scènes est affichée.
export const onScreen = (el: Element | null = document.querySelector('.scenes-panel')) => !document.hidden && !!el?.getClientRects().length

/**
 * Aperçu d'une scène, redemandé dès que le précédent est arrivé (au plus toutes les `everyMs`).
 * En pause quand la page est cachée, pour ne rien coûter pendant le jeu.
 * `version` : en démo, l'aperçu n'est redessiné que quand la scène change.
 */
export function useShot(scene: string, width: number, everyMs: number, version: unknown) {
  const [shot, setShot] = useState<{ scene: string; image: string } | null>(null)
  const redraw = isLive ? null : version
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    async function next() {
      const visible = onScreen()
      if (visible || !isLive) {
        try {
          const image = await obsShot(scene, width)
          if (!cancelled) setShot({ scene, image })
        } catch { /* scène renommée ou OBS fermé : la prochaine lecture de l'état le dira */ }
      }
      if (!cancelled && isLive) timer = setTimeout(next, visible ? everyMs : 500)
    }
    next()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [scene, width, everyMs, redraw])
  return shot?.scene === scene ? shot.image : ''
}

/**
 * Aperçu animé d'une scène, dessiné dans un canvas sans repasser par React à chaque image.
 * `paused` : la vraie vidéo d'OBS est affichée à la place.
 * Le rythme et la taille s'adaptent au PC (pace.ts). En pause dès qu'on ne le voit plus.
 */
export function useLiveView(scene: string, streaming: boolean, paused: boolean) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const el = canvas.current
    if (!el || paused) return
    const stop = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let pace = firstPace
    let first = true // la première image ouvre la liaison : sa durée ne veut rien dire
    let inView = true
    const seen = new IntersectionObserver(([e]) => { inView = e.isIntersecting })
    seen.observe(el)

    async function next() {
      let wait = 400
      if (el && inView && onScreen(el)) {
        const start = performance.now()
        try {
          const shown = Math.ceil(el.clientWidth * window.devicePixelRatio)
          const { image, busy } = await obsFrame(scene, Math.min(pace.width, Math.max(320, shown)), stop.signal)
          const bitmap = await createImageBitmap(image)
          if (stop.signal.aborted) return bitmap.close()
          if (el.width !== bitmap.width || el.height !== bitmap.height) { el.width = bitmap.width; el.height = bitmap.height }
          el.getContext('2d')?.drawImage(bitmap, 0, 0)
          bitmap.close()
          setBusy(busy)
          const spent = performance.now() - start
          if (!first) pace = afterFrame(pace, spent, start, { streaming, busy })
          first = false
          wait = Math.max(0, pace.every - spent)
        } catch {
          if (stop.signal.aborted) return
          wait = 1000 // scène renommée ou OBS fermé : la prochaine lecture de l'état le dira
        }
      }
      timer = setTimeout(next, wait)
    }
    next()
    return () => { stop.abort(); clearTimeout(timer); seen.disconnect() }
  }, [scene, streaming, paused])
  return { canvas, busy }
}
