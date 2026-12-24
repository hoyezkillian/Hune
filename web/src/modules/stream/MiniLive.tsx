// Le retour du live en petit, dans un coin, sur toutes les pages de Hune (comme le mini-lecteur de YouTube).
// On le glisse vers un autre coin, on l'agrandit par son bord, un clic ramène aux scènes.
import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useObs } from '../../core/api'
import { goTo } from '../../core/goto'
import type { ObsState } from '../../core/types'
import { clampWidth, cornerByKey, nearestCorner, setMini, useMini, useStageSeen, type Corner } from './mini'
import { IconCross, IconExpand } from './sceneIcons'
import { ScenePicture } from './SceneStage'
import { useObsVideo } from './useObsVideo'

export function MiniLive() {
  const { on } = useMini()
  const stageSeen = useStageSeen()
  return on && !stageSeen ? <Connected /> : null
}

function Connected() {
  const { data } = useObs()
  return data?.connected ? <Window obs={data} /> : null
}

const openScenes = () => goTo('stream', ['obs-scenes'])
const calm = () => document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Suit le doigt ou la souris jusqu'au relâchement. `moved` est faux pour un simple clic. */
function follow(e: PointerEvent<HTMLElement>, onMove: (dx: number, dy: number) => void, onEnd: (moved: boolean, canceled: boolean) => void) {
  const el = e.currentTarget
  const { pointerId, clientX, clientY } = e
  let moved = false
  el.setPointerCapture(pointerId)
  const move = (ev: globalThis.PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    const dx = ev.clientX - clientX
    const dy = ev.clientY - clientY
    if (!moved && Math.hypot(dx, dy) < 5) return
    moved = true
    onMove(dx, dy)
  }
  const end = (ev: globalThis.PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    el.removeEventListener('pointermove', move)
    el.removeEventListener('pointerup', end)
    el.removeEventListener('pointercancel', end)
    onEnd(moved, ev.type === 'pointercancel')
  }
  el.addEventListener('pointermove', move)
  el.addEventListener('pointerup', end)
  el.addEventListener('pointercancel', end)
}

function Window({ obs }: { obs: ObsState }) {
  const { corner, width } = useMini()
  const box = useRef<HTMLElement>(null)
  const from = useRef<DOMRect | null>(null) // d'où elle part quand elle change de coin
  const video = useObsVideo(obs.video, obs.streaming)
  const scene = obs.scenes.find((s) => s.name === obs.current)

  function moveTo(next: Corner) {
    const el = box.current
    if (!el) return
    const start = el.getBoundingClientRect()
    el.style.transform = ''
    if (next === corner) glide(el, start)
    else { from.current = start; setMini({ corner: next }) }
  }
  useLayoutEffect(() => {
    if (from.current && box.current) glide(box.current, from.current)
    from.current = null
  }, [corner])

  function drag(e: PointerEvent<HTMLElement>) {
    const el = box.current
    if (e.button !== 0 || !el) return
    follow(e, (dx, dy) => { el.style.transform = `translate(${dx}px, ${dy}px)` }, (moved, canceled) => {
      if (!moved) return canceled ? undefined : openScenes()
      if (canceled) return moveTo(corner)
      const r = el.getBoundingClientRect()
      const page = document.getElementById('contenu')?.getBoundingClientRect()
      moveTo(nearestCorner(r.left + r.width / 2, r.top + r.height / 2, { left: Math.max(0, page?.left ?? 0), top: 0, right: window.innerWidth, bottom: window.innerHeight }))
    })
  }

  function resize(e: PointerEvent<HTMLElement>) {
    const el = box.current
    if (e.button !== 0 || !el) return
    const start = el.offsetWidth
    const ratio = start / el.offsetHeight
    let next = start
    follow(e, (dx, dy) => {
      // La poignée est du côté du centre de l'écran : tirer vers le centre agrandit.
      const x = corner[1] === 'r' ? -dx : dx
      const y = (corner[0] === 'b' ? -dy : dy) * ratio
      next = clampWidth(start + (Math.abs(x) > Math.abs(y) ? x : y))
      el.style.width = `${next}px`
    }, (moved, canceled) => {
      if (moved && !canceled) setMini({ width: Math.min(next, el.offsetWidth) })
      else el.style.width = `${width}px`
    })
  }

  function onKey(e: KeyboardEvent) {
    const next = cornerByKey(corner, e.key)
    if (next) moveTo(next)
    else if (e.key === '+' || e.key === '-') setMini({ width: clampWidth(width + (e.key === '+' ? 40 : -40)) })
    else return
    e.preventDefault()
  }

  if (!scene) return null
  return (
    <section ref={box} className={`mini-live is-${corner}`} style={{ width }} aria-label="Retour du live en petit" onKeyDown={onKey}>
      <div className="mini-picture" style={{ aspectRatio: obs.width / obs.height || 16 / 9 }} title="Glisse-moi dans un autre coin, clique pour ouvrir tes scènes" onPointerDown={drag}>
        <ScenePicture key={scene.name} scene={scene} streaming={obs.streaming} video={video} />
        <span className="scene-badge">{obs.streaming && <span className="status-dot" aria-hidden />}{obs.streaming ? 'en direct' : 'hors live'}<span className="mini-scene">{scene.name}</span></span>
      </div>
      <div className="mini-tools">
        <button type="button" title="Ouvrir mes scènes" aria-label="Ouvrir mes scènes (flèches : changer de coin, + et - : changer la taille)" onClick={openScenes}><IconExpand /></button>
        <button type="button" title="Fermer" aria-label="Fermer le retour du live" onClick={() => setMini({ on: false })}><IconCross /></button>
      </div>
      <span className="mini-handle" aria-hidden onPointerDown={resize} />
    </section>
  )
}

/** Glisse de l'ancienne place à la nouvelle */
function glide(el: HTMLElement, start: DOMRect) {
  if (calm()) return
  const end = el.getBoundingClientRect()
  el.animate([{ transform: `translate(${start.left - end.left}px, ${start.top - end.top}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, .8, .2, 1)' })
}
