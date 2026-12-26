// La caméra et le chat, ensemble : l'un au-dessus, au-dessous ou à côté de l'autre. Le trait entre
// les deux se tire pour donner plus de place à l'un.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { isLive, savePanel, useObs } from '../../core/api'
import type { PanelSettings } from '../../core/types'
import { ChatLog } from '../stream/Chat'
import { useLiveView } from '../stream/useShots'
import { clampShare, duoRatio, pictured, sideBySide } from './cameras'

export function Duo({ settings, cam, chat, pull, onSettings }: {
  settings: PanelSettings; cam: boolean; chat: boolean
  /** On peut tirer le trait : pas en jeu, où la souris traverse */
  pull: boolean
  onSettings: () => void
}) {
  const [draft, setDraft] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  if (!cam && !chat) return null
  if (!cam) return <div className="panel-duo is-chat"><ChatLog /></div>
  if (!chat) return <div className="panel-duo is-cam"><Camera name={settings.camName} /></div>

  const layout = settings.layout === 'split' ? 'below' : settings.layout
  const row = sideBySide(layout)
  const first = layout === 'left' || layout === 'above' // le chat d'abord
  const share = draft ?? settings.share
  const save = (v: number) => savePanel({ share: v }).then(onSettings, () => {}).finally(() => setDraft(null))

  function grab(e: PointerEvent<HTMLElement>) {
    const el = e.currentTarget
    const r = box.current?.getBoundingClientRect()
    if (e.button !== 0 || !r) return
    e.stopPropagation()
    el.setPointerCapture(e.pointerId)
    let next = share
    const move = (ev: globalThis.PointerEvent) => {
      const at = row ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height
      next = clampShare(first ? at : 1 - at)
      setDraft(next)
    }
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      void save(next)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }
  function onKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key]
    if (!step) return
    e.preventDefault()
    void save(clampShare(share + (first ? step : -step)))
  }

  const parts: ReactNode[] = [
    <Camera key="cam" name={settings.camName} />,
    pull && <span key="bar" className="duo-bar" role="separator" tabIndex={0} aria-orientation={row ? 'vertical' : 'horizontal'} aria-label="Place entre la caméra et le chat" aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(share * 100)}
      title="Tire pour donner plus de place à l’un ou à l’autre" onPointerDown={grab} onKeyDown={onKey} />,
    <div key="chat" className="duo-chat"><ChatLog /></div>,
  ]
  return (
    <div ref={box} className={`panel-duo is-both ${row ? 'is-row' : ''}`} style={{ '--ratio': duoRatio(layout, share), '--first': `${(first ? share : 1 - share) * 100}%` } as CSSProperties}>
      {first ? parts.reverse() : parts}
    </div>
  )
}

/** L'image vient d'OBS, qui garde la caméra : Hune ne l'ouvre jamais lui-même, OBS ne pourrait plus la prendre. */
function Camera({ name }: { name: string }) {
  const { data: obs } = useObs(5_000)
  if (!isLive) return <div className="duo-cam"><DemoCamera /></div>
  const source = obs?.connected ? pictured(obs, name) : ''
  return (
    <div className="duo-cam">
      {source && obs ? <LiveCamera key={source} source={source} streaming={obs.streaming} />
        : <p className="muted small">{!obs ? 'Chargement…' : obs.connected ? 'Ajoute ta caméra à une scène d’OBS pour la voir ici.' : 'Ouvre OBS pour voir ta caméra ici.'}</p>}
    </div>
  )
}

function LiveCamera({ source, streaming }: { source: string; streaming: boolean }) {
  const { canvas } = useLiveView(source, streaming, false)
  return <canvas ref={canvas} role="img" aria-label="Retour de ta caméra" />
}

/** Démo : une silhouette, pas une vraie personne */
const DemoCamera = () => (
  <svg viewBox="0 0 160 90" role="img" aria-label="Retour de ta caméra (démo)">
    <rect width="160" height="90" fill="#24262b" />
    <circle cx="128" cy="20" r="26" fill="#33363d" />
    <rect x="10" y="12" width="30" height="40" rx="2" fill="#2e3138" />
    <path d="M40 90c2-22 18-28 40-28s38 6 40 28z" fill="#7b808b" />
    <circle cx="80" cy="42" r="17" fill="#a9adb6" />
    <path d="M61 43a19 19 0 0 1 38 0" fill="none" stroke="#50545e" strokeWidth="4" />
    <rect x="57" y="39" width="7" height="13" rx="3" fill="#50545e" /><rect x="96" y="39" width="7" height="13" rx="3" fill="#50545e" />
  </svg>
)
