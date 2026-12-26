// L'image de la scène en grand. Un élément se glisse, s'agrandit par ses coins et se règle par
// ses côtés, comme sur Canva.
import { useState, type PointerEvent } from 'react'
import { isLive } from '../../core/api'
import type { ObsItem, ObsPlace, ObsRect, ObsScene } from '../../core/types'
import { cropSide, dragSide, isPage, kindLabels, moveRect, resizeRect, sides, type Corner, type Side, type SideMode } from './scenes'
import type { ObsVideo } from './useObsVideo'
import { useLiveView, useShot } from './useShots'

/** La vraie vidéo d'OBS pour la scène affichée ; des images prises une à une pour une scène qu'on prépare */
function LiveView({ scene, streaming, video }: { scene: string; streaming: boolean; video: ObsVideo | null }) {
  const playing = !!video?.playing
  const { canvas, busy } = useLiveView(scene, streaming, playing)
  return (
    <>
      <canvas ref={canvas} role="img" aria-label={`Aperçu de la scène ${scene}`} hidden={playing} />
      {video && <video ref={video.attach} muted playsInline aria-label={`Vidéo de la scène ${scene}`} hidden={!playing} />}
      {busy && !playing && <span className="stage-note">Aperçu ralenti pour protéger ton live</span>}
    </>
  )
}

/** Démo : une image dessinée, refaite quand la scène change */
function DemoView({ scene }: { scene: ObsScene }) {
  const image = useShot(scene.name, 960, 1000, scene)
  return image ? <img src={image} alt={`Aperçu de la scène ${scene.name}`} draggable={false} /> : null
}

/** L'image d'une scène, sans rien à manipuler : grand aperçu et mini-fenêtre */
export function ScenePicture({ scene, streaming, video }: { scene: ObsScene; streaming: boolean; video: ObsVideo | null }) {
  return isLive ? <LiveView scene={scene.name} streaming={streaming} video={video} /> : <DemoView scene={scene} />
}

export function SceneStage({ scene, ratio, streaming, video, selected, onSelect, side, onPlace }: {
  scene: ObsScene; ratio: number; streaming: boolean; video: ObsVideo | null; selected: number | null
  onSelect: (id: number | null) => void; side: (i: ObsItem) => SideMode; onPlace: (id: number, place: ObsPlace) => Promise<unknown>
}) {
  // Pendant le geste, le cadre suit la souris ; OBS reçoit la place au relâchement.
  const [draft, setDraft] = useState<{ id: number; rect: ObsRect } | null>(null)

  function grab(e: PointerEvent<HTMLElement>, item: ObsItem, r0: ObsRect, handle: Corner | Side | null) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const id = item.id
    onSelect(id)
    const box = (e.currentTarget.closest('.stage') as HTMLElement).getBoundingClientRect()
    const from = { x: e.clientX, y: e.clientY }
    let place: ObsPlace | null = null
    const at = (x: number, y: number): ObsPlace => {
      if (!handle) return { rect: moveRect(r0, (x - from.x) / box.width, (y - from.y) / box.height) }
      const px = (x - box.left) / box.width, py = (y - box.top) / box.height
      if (handle.length === 2) {
        const rect = resizeRect(r0, handle as Corner, px, py)
        // Un coin du chat agrandit aussi son texte ; un côté laisse juste plus de place aux messages.
        return item.chat ? { rect, chat: { ...item.chat, size: Math.min(200, Math.max(8, Math.round((item.chat.size * rect.w) / r0.w))) } } : { rect }
      }
      const s = handle as Side, p = s === 'w' || s === 'e' ? px : py
      if (isPage(item)) return { rect: dragSide(r0, s, p) }
      return side(item) === 'crop' ? cropSide(r0, item.crop, s, p) : { rect: dragSide(r0, s, p), stretch: true }
    }
    const move = (ev: globalThis.PointerEvent) => {
      if (!place && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 4) return // simple clic : on ne bouge rien
      place = at(ev.clientX, ev.clientY)
      setDraft({ id, rect: place.rect })
    }
    const stop = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      if (place && ev.type === 'pointerup') onPlace(id, place).finally(() => setDraft(null))
      else setDraft(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  return (
    <div className="stage" style={{ aspectRatio: ratio }} onPointerDown={() => onSelect(null)}>
      <ScenePicture key={scene.name} scene={scene} streaming={streaming} video={video} />
      {/* du fond vers le premier plan ; l'élément choisi passe au-dessus pour rester attrapable */}
      {scene.items.filter((i) => i.visible && i.rect && i.kind !== 'color').reverse().map((i) => {
        const r = draft?.id === i.id ? draft.rect : (i.rect as ObsRect)
        const on = selected === i.id
        return (
          <div key={i.id} className={`stage-box${on ? ' is-on' : ''}`} style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
            onPointerDown={(e) => grab(e, i, r, null)}>
            <span className="stage-label">{i.name || kindLabels[i.kind]}</span>
            {on && sides.map((s) => <span key={s} className={`stage-side s-${s}`} onPointerDown={(e) => grab(e, i, r, s)} />)}
            {on && (['nw', 'ne', 'sw', 'se'] as Corner[]).map((c) => <span key={c} className={`stage-handle h-${c}`} onPointerDown={(e) => grab(e, i, r, c)} />)}
          </div>
        )
      })}
    </div>
  )
}
