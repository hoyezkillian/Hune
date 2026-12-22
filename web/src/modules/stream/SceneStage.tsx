// L'image de la scène en grand. Un élément se glisse et s'agrandit par ses coins, comme sur Canva.
import { useState, type PointerEvent } from 'react'
import type { ObsRect, ObsScene } from '../../core/types'
import { kindLabels, moveRect, resizeRect, type Corner } from './scenes'
import { useShot } from './useShots'

export function SceneStage({ scene, ratio, selected, onSelect, onPlace }: {
  scene: ObsScene; ratio: number; selected: number | null
  onSelect: (id: number | null) => void; onPlace: (id: number, rect: ObsRect) => Promise<unknown>
}) {
  const image = useShot(scene.name, 960, 1000, scene)
  // Pendant le geste, le cadre suit la souris ; OBS reçoit la place au relâchement.
  const [draft, setDraft] = useState<{ id: number; rect: ObsRect } | null>(null)

  function grab(e: PointerEvent<HTMLElement>, id: number, r0: ObsRect, corner: Corner | null) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onSelect(id)
    const box = (e.currentTarget.closest('.stage') as HTMLElement).getBoundingClientRect()
    const from = { x: e.clientX, y: e.clientY }
    let rect: ObsRect | null = null
    const move = (ev: globalThis.PointerEvent) => {
      if (!rect && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return // simple clic : on ne bouge rien
      rect = corner
        ? resizeRect(r0, corner, (ev.clientX - box.left) / box.width, (ev.clientY - box.top) / box.height)
        : moveRect(r0, (ev.clientX - from.x) / box.width, (ev.clientY - from.y) / box.height)
      setDraft({ id, rect })
    }
    const stop = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (rect && ev.type === 'pointerup') onPlace(id, rect).finally(() => setDraft(null))
      else setDraft(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return (
    <div className="stage" style={{ aspectRatio: ratio }} onPointerDown={() => onSelect(null)}>
      {image && <img src={image} alt={`Aperçu de la scène ${scene.name}`} draggable={false} />}
      {/* du fond vers le premier plan ; l'élément choisi passe au-dessus pour rester attrapable */}
      {scene.items.filter((i) => i.visible && i.rect && i.kind !== 'color').reverse().map((i) => {
        const r = draft?.id === i.id ? draft.rect : (i.rect as ObsRect)
        const on = selected === i.id
        return (
          <div key={i.id} className={`stage-box${on ? ' is-on' : ''}`} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
            onPointerDown={(e) => grab(e, i.id, r, null)}>
            <span className="stage-label">{i.name || kindLabels[i.kind]}</span>
            {on && (['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => <span key={c} className={`stage-handle h-${c}`} onPointerDown={(e) => grab(e, i.id, r, c)} />)}
          </div>
        )
      })}
    </div>
  )
}
