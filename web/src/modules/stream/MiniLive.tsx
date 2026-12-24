// Le live et son chat en petit, dans un coin, sur toutes les pages de Hune (comme le mini-lecteur de YouTube).
// On le glisse vers un autre coin, on l'agrandit par son bord, un clic ramène aux scènes.
import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useObs } from '../../core/api'
import { goTo } from '../../core/goto'
import type { ObsState } from '../../core/types'
import { ChatLog } from './Chat'
import { clampChat, clampWidth, cornerByKey, nearestCorner, setMini, useChatSeen, useMini, useStageSeen, type Corner } from './mini'
import { IconChat, IconCross, IconExpand } from './sceneIcons'
import { ScenePicture } from './SceneStage'
import { useObsVideo } from './useObsVideo'

export function MiniLive() {
  const { on, chat } = useMini()
  const stageSeen = useStageSeen()
  const chatSeen = useChatSeen()
  const showChat = chat && !chatSeen
  if (on && !stageSeen) return <WithVideo chat={showChat} />
  return showChat ? <Window obs={null} chat /> : null
}

function WithVideo({ chat }: { chat: boolean }) {
  const { data } = useObs()
  const obs = data?.connected && data.scenes.some((s) => s.name === data.current) ? data : null
  return obs || chat ? <Window obs={obs} chat={chat} /> : null // OBS fermé : le chat reste seul
}

/** L'image de la scène affichée et son étiquette */
function Picture({ obs }: { obs: ObsState }) {
  const video = useObsVideo(obs.video, obs.streaming)
  const scene = obs.scenes.find((s) => s.name === obs.current)
  if (!scene) return null
  return (
    <>
      <ScenePicture key={scene.name} scene={scene} streaming={obs.streaming} video={video} />
      <span className="scene-badge">{obs.streaming && <span className="status-dot" aria-hidden />}{obs.streaming ? 'en direct' : 'hors live'}<span className="mini-scene">{scene.name}</span></span>
    </>
  )
}

const openScenes = () => goTo('stream', ['obs-scenes'])
const openChat = () => goTo('stream', ['chat', 'twitch-needed'])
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

function Window({ obs, chat }: { obs: ObsState | null; chat: boolean }) {
  const { corner, width, chatHeight } = useMini()
  const box = useRef<HTMLElement>(null)
  const from = useRef<DOMRect | null>(null) // d'où elle part quand elle change de coin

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

  function drag(e: PointerEvent<HTMLElement>, onClick: () => void) {
    const el = box.current
    if (e.button !== 0 || !el) return
    follow(e, (dx, dy) => { el.style.transform = `translate(${dx}px, ${dy}px)` }, (moved, canceled) => {
      if (!moved) return canceled ? undefined : onClick()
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
    const startHeight = el.offsetHeight
    const log = el.querySelector<HTMLElement>('.mini-chat')
    const ratio = obs ? obs.width / obs.height || 16 / 9 : Infinity // sans vidéo, la largeur ne prend pas de hauteur
    let next = start
    let nextChat = chatHeight
    follow(e, (dx, dy) => {
      // La poignée est du côté du centre de l'écran : tirer vers le centre agrandit.
      const x = corner[1] === 'r' ? -dx : dx
      const y = corner[0] === 'b' ? -dy : dy
      if (log) { // avec le chat, chaque sens se règle à part : la largeur, puis la hauteur du chat
        next = clampWidth(start + x)
        nextChat = clampChat(startHeight + y - next / ratio)
        log.style.height = `${nextChat}px`
      } else next = clampWidth(start + (Math.abs(x) > Math.abs(y * ratio) ? x : y * ratio))
      el.style.width = `${next}px`
    }, (moved, canceled) => {
      if (moved && !canceled) return setMini({ width: Math.min(next, el.offsetWidth), ...(log && { chatHeight: clampChat(Math.min(nextChat, log.offsetHeight)) }) })
      el.style.width = `${width}px`
      if (log) log.style.height = `${chatHeight}px`
    })
  }

  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('.chat-scroll')) return // là, les flèches font défiler le chat
    const next = cornerByKey(corner, e.key)
    if (next) moveTo(next)
    else if (e.key === '+' || e.key === '-') setMini({ width: clampWidth(width + (e.key === '+' ? 40 : -40)) })
    else return
    e.preventDefault()
  }

  const hint = 'Glisse-moi dans un autre coin'
  return (
    <section ref={box} className={`mini-live is-${corner}${chat ? ' has-chat' : ''}`} style={{ width }} aria-label={obs ? 'Retour du live en petit' : 'Chat en petit'} onKeyDown={onKey}>
      {obs && (
        <div className="mini-video">
          <div className="mini-picture" style={{ aspectRatio: obs.width / obs.height || 16 / 9 }} title={`${hint}, clique pour ouvrir tes scènes`} onPointerDown={(e) => drag(e, openScenes)}><Picture obs={obs} /></div>
          <div className="mini-tools">
            {!chat && <button type="button" title="Afficher le chat" aria-label="Afficher le chat" onClick={() => setMini({ chat: true })}><IconChat /></button>}
            <button type="button" title="Ouvrir mes scènes" aria-label="Ouvrir mes scènes (flèches : changer de coin, + et - : changer la taille)" onClick={openScenes}><IconExpand /></button>
            <button type="button" title="Fermer" aria-label="Fermer le retour du live" onClick={() => setMini({ on: false })}><IconCross /></button>
          </div>
        </div>
      )}
      {chat && (
        <div className="mini-chat" style={{ height: chatHeight }}>
          <header title={`${hint}, clique pour ouvrir le chat en grand`} onPointerDown={(e) => drag(e, openChat)}>
            <b>Chat</b>
            <span>
              <button type="button" title="Ouvrir le chat en grand" aria-label="Ouvrir le chat en grand (flèches : changer de coin, + et - : changer la taille)" onPointerDown={(e) => e.stopPropagation()} onClick={openChat}><IconExpand /></button>
              <button type="button" title="Fermer le chat" aria-label="Fermer le chat" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMini({ chat: false })}><IconCross /></button>
            </span>
          </header>
          <ChatLog />
        </div>
      )}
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
