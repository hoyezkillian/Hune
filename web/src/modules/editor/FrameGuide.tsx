// Sur le lecteur : le cadre de l'image finale (vertical, carré) et, pour « Jeu + facecam »,
// le cadre de la caméra, qu'on dessine en glissant la souris.
import { useRef, type PointerEvent, type RefObject } from 'react'
import type { EditorRect } from '../../core/types'
import { subRect, useContentRect } from './useContentRect'

export function FrameGuide({ target, format, reframe, cam, drawing, onCam }: {
  target: RefObject<HTMLElement | null>; format: string; reframe: string; cam: EditorRect; drawing: boolean; onCam: (r: EditorRect) => void
}) {
  const full = useContentRect(target)
  const start = useRef<{ x: number; y: number } | null>(null)
  if (!full || (format !== 'vertical' && format !== 'square')) return null
  const frame = subRect(full, format)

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

  const facecam = reframe === 'facecam'
  return (
    <div className={`frame-guide${drawing ? ' is-drawing' : ''}`} style={full}
      onPointerDown={drawing ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e) } : undefined}
      onPointerMove={drawing ? (e) => drag(e, false) : undefined}
      onPointerUp={drawing ? (e) => drag(e, true) : undefined}>
      {(reframe === 'center' || reframe === 'auto') && (
        <div className={`frame-box${reframe === 'auto' ? ' is-auto' : ''}`} style={{ left: frame.left - full.left, top: frame.top - full.top, width: frame.width, height: frame.height }}>
          <span className="frame-label">{reframe === 'auto' ? 'le cadre suivra l’action' : 'image gardée'}</span>
        </div>
      )}
      {facecam && (
        <div className="frame-cam" style={{ left: `${cam.x * 100}%`, top: `${cam.y * 100}%`, width: `${cam.w * 100}%`, height: `${cam.h * 100}%` }}>
          <span className="frame-label">ta caméra</span>
        </div>
      )}
      {drawing && <span className="frame-hint">Glisse la souris autour de ta caméra</span>}
    </div>
  )
}
