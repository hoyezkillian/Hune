// La page affichée dans la fenêtre par-dessus le jeu (#/panel).
import { useCallback, useEffect, useRef } from 'react'
import { keepPanel, usePanel } from '../../core/api'
import { applyPrefs } from '../../core/prefs'
import { tellHost, useHost, type HostState, type PanelState } from './host'
import { modeOf } from './look'
import { ChatPanel, Panel } from './Panel'

export function PanelPage({ chatOnly }: { chatOnly: boolean }) {
  const host = useHost()
  const { state } = host
  const box = useRef<HTMLDivElement>(null)
  const fill = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.page = 'panel'
    applyPrefs()
    tellHost('ready')
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (state === 'arrange') keepPanel().catch(() => tellHost('close')) // les deux vignettes à la fois
      else tellHost('close')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state])

  // La fenêtre prend la hauteur de son contenu, ou le contenu celle choisie en tirant les bords.
  const tellSize = useCallback(() => {
    const h = Math.ceil(box.current?.getBoundingClientRect().height ?? 0)
    if (fill.current) tellHost('fill')
    else if (h >= 40) tellHost(`size:${h}`)
  }, [])
  const onFill = useCallback((on: boolean) => { fill.current = on; tellSize() }, [tellSize])
  useEffect(() => {
    if (!box.current) return
    const size = new ResizeObserver(tellSize)
    size.observe(box.current)
    return () => size.disconnect()
  }, [tellSize])

  // La fenêtre reste invisible jusqu'à ce signal : le contenu est là et dessiné, pas un carré vide.
  useEffect(() => {
    if (state === 'closed') return
    let stop = false
    let frame = 0
    let timer: ReturnType<typeof setTimeout>
    const done = () => { if (!stop) { stop = true; tellHost(`drawn:${state}`) } }
    const look = () => {
      if (stop) return
      const el = box.current
      if (!el || !(el.innerText.trim() || el.querySelector('canvas')) || el.offsetHeight < 40) { timer = setTimeout(look, 40); return }
      tellSize()
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(done) })
      timer = setTimeout(done, 400) // Windows ne donne pas toujours d'image à une fenêtre invisible
    }
    look()
    return () => { stop = true; clearTimeout(timer); cancelAnimationFrame(frame) }
  }, [state, tellSize])

  return <div ref={box}>{state !== 'closed' && <Shown {...host} state={state} chatOnly={chatOnly} onFill={onFill} />}</div>
}

function Shown({ chatOnly, ...host }: HostState & { state: Exclude<PanelState, 'closed'>; chatOnly: boolean; onFill: (fill: boolean) => void }) {
  const { data, error, reload } = usePanel()
  const settings = data?.settings ?? null
  const mode = settings ? modeOf(settings) : 'dark'
  useEffect(() => { document.documentElement.dataset.theme = mode }, [mode])
  if (!settings && !error) return null // pas encore : la fenêtre attend, invisible, pour ne pas changer de couleur sous les yeux
  const Shape = chatOnly ? ChatPanel : Panel
  return <Shape {...host} settings={settings} onSettings={reload} tell={tellHost} />
}
