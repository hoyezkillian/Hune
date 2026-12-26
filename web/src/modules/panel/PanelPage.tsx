// La page affichée dans la fenêtre par-dessus le jeu (#/panel).
import { useEffect, useRef } from 'react'
import { usePanel } from '../../core/api'
import { applyPrefs } from '../../core/prefs'
import { tellHost, useHost, type PanelState } from './host'
import { Panel } from './Panel'

export function PanelPage() {
  const { state, minimized } = useHost()
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark' // un panneau clair éblouirait en plein jeu
    document.documentElement.dataset.page = 'panel'
    applyPrefs()
    tellHost('ready')
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') tellHost('close') }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // La fenêtre prend la hauteur de son contenu.
  useEffect(() => {
    if (!box.current) return
    const size = new ResizeObserver(([e]) => {
      const h = Math.ceil(e.borderBoxSize[0].blockSize)
      if (h >= 40) tellHost(`size:${h}`)
    })
    size.observe(box.current)
    return () => size.disconnect()
  }, [])

  return <div ref={box}>{state !== 'closed' && <Shown state={state} minimized={minimized} />}</div>
}

function Shown({ state, minimized }: { state: Exclude<PanelState, 'closed'>; minimized: boolean }) {
  const { data, reload } = usePanel()
  return <Panel state={state} minimized={minimized} settings={data?.settings ?? null} onSettings={reload} tell={tellHost} />
}
