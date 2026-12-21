// Sur le lecteur : le cadre de l'image finale (vertical, carré, 4:5) et, pour « Jeu + facecam »,
// le cadre de la caméra, qu'on dessine en glissant la souris. En « À la main », le cadre se
// déplace et s'agrandit comme on veut, à la forme du format choisi (en 16:9, ça fait un zoom).
import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { EditorRect } from '../../core/types'
import { formatRatio, isFramed } from './segments'
import { fitCrop, subRect, useContentRect } from './useContentRect'

type Corner = 'nw' | 'ne' | 'sw' | 'se'

export function FrameGuide({ target, format, reframe, cam, crop, drawing, onCam, onCrop }: {
  target: RefObject<HTMLElement | null>; format: string; reframe: string; cam: EditorRect; crop: EditorRect | null; drawing: boolean
  onCam: (r: EditorRect) => void; onCrop: (r: EditorRect) => void
}) {
  const full = useContentRect(target)
  const start = useRef<{ x: number; y: number } | null>(null)
  const manual = reframe === 'manual'
  const src = full ? full.width / full.height : 16 / 9
  const ratio = formatRatio(format)

  // Le cadre garde toujours la forme du format : on le corrige quand le format change.
  const fitted = manual ? fitCrop(crop, ratio, src) : null
  const stale = !!fitted && (!crop || ['x', 'y', 'w', 'h'].some((k) => Math.abs(fitted[k as keyof EditorRect] - crop[k as keyof EditorRect]) > 0.001))
  useEffect(() => { if (stale && fitted && full) onCrop(fitted) }, [stale, fitted, full, onCrop])

  if (!full || (!manual && !isFramed(format))) return null
  const frame = subRect(full, format, fitted)

  // Position de la souris en fractions de l'image d'origine.
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const drag = (e: PointerEvent<HTMLDivElement>, end: boolean) => {
    if (!start.current) return
    const p = at(e)
    const x = Math.min(start.current.x, p.x), y = Math.min(start.current.y, p.y)
    const w = Math.abs(p.x - start.current.x), h = Math.abs(p.y - start.current.y)
    if (w > 0.03 && h > 0.03) onCam({ x, y, w, h })
    if (end) start.current = null
  }

  // Cadre à la main : glisser l'intérieur le déplace, tirer un coin l'agrandit (le coin opposé ne bouge pas).
  const grabCrop = (e: PointerEvent<HTMLElement>, corner: Corner | null) => {
    if (!fitted || !drawing || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const box = (e.currentTarget.closest('.frame-guide') as HTMLElement).getBoundingClientRect()
    const W = box.width, H = box.height
    const c0 = fitted, p0 = { x: e.clientX, y: e.clientY }
    const round = (v: number) => Math.round(v * 10000) / 10000
    const move = (ev: globalThis.PointerEvent) => {
      if (!corner) {
        const x = Math.min(1 - c0.w, Math.max(0, c0.x + (ev.clientX - p0.x) / W))
        const y = Math.min(1 - c0.h, Math.max(0, c0.y + (ev.clientY - p0.y) / H))
        onCrop({ ...c0, x: round(x), y: round(y) })
        return
      }
      // Coin fixe (en pixels), puis la plus grande taille à la bonne forme qui reste dans l'image.
      const left = corner.endsWith('w'), top = corner.startsWith('n')
      const ax = (left ? c0.x + c0.w : c0.x) * W, ay = (top ? c0.y + c0.h : c0.y) * H
      const px = ev.clientX - box.left, py = ev.clientY - box.top
      const R = ratio // largeur / hauteur en pixels
      let w = Math.max(Math.abs(px - ax), Math.abs(py - ay) * R)
      w = Math.min(w, left ? ax : W - ax, (top ? ay : H - ay) * R)
      w = Math.max(w, H * 0.1 * R)
      const h = w / R
      onCrop({ x: round((left ? ax - w : ax) / W), y: round((top ? ay - h : ay) / H), w: round(w / W), h: round(h / H) })
    }
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const facecam = reframe === 'facecam'
  const camDrawing = drawing && facecam
  const showBox = manual || reframe === 'center' || reframe === 'auto'
  return (
    <div className={`frame-guide${camDrawing ? ' is-drawing' : ''}`} style={full}
      onPointerDown={camDrawing ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e) } : undefined}
      onPointerMove={camDrawing ? (e) => drag(e, false) : undefined}
      onPointerUp={camDrawing ? (e) => drag(e, true) : undefined}>
      {showBox && (
        <div className={`frame-box${reframe === 'auto' ? ' is-auto' : ''}${manual ? ' is-manual' : ''}${manual && drawing ? ' is-editing' : ''}`}
          style={{ left: frame.left - full.left, top: frame.top - full.top, width: frame.width, height: frame.height }}
          onPointerDown={manual ? (e) => grabCrop(e, null) : undefined}>
          <span className="frame-label">{reframe === 'auto' ? 'le cadre suivra l’action' : manual ? (drawing ? 'glisse le cadre, tire un coin' : 'ton cadre') : 'image gardée'}</span>
          {manual && drawing && (['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => (
            <span key={c} className={`frame-handle h-${c}`} onPointerDown={(e) => grabCrop(e, c)} />
          ))}
        </div>
      )}
      {facecam && (
        <div className="frame-cam" style={{ left: `${cam.x * 100}%`, top: `${cam.y * 100}%`, width: `${cam.w * 100}%`, height: `${cam.h * 100}%` }}>
          <span className="frame-label">ta caméra</span>
        </div>
      )}
      {camDrawing && <span className="frame-hint">Glisse la souris autour de ta caméra</span>}
    </div>
  )
}
