// La visite guidée : la page s'assombrit, le vrai bouton est encadré, une bulle dit à quoi il sert.
// Tout est dans un <dialog> natif : la page derrière ne peut pas être cliquée par erreur
// (« Lancer le live »…), le clavier reste dans la bulle, Échap quitte la visite.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { closeMenuEditing } from '../../components/menuEditing'
import { usePrefs } from '../../core/prefs'
import { showGuide } from './guide'
import { placeBubble, visible, type Rect } from './place'
import type { TourStep } from './tourSteps'
import './setup.css'

const LOOK_MS = 120
const SETUP_MS = 1000 // le temps de savoir si Steam, Twitch ou OBS est branché
const GIVE_UP_MS = 2500 // une carte peut manquer (Steam absent…) : la bulle passe alors au centre
const FRAME_MS = 750

const shown = (selector: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLElement>(selector)].find((el) => el.getClientRects().length > 0) ?? null

const rectOf = (el: HTMLElement): Rect => {
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
}

/** Ouvre l'onglet de la page où se trouve la zone ; vrai si elle est prête à être montrée. */
function reveal(selector: string): HTMLElement | null {
  const el = shown(selector)
  if (el) return el
  const panel = document.querySelector(selector)?.closest<HTMLElement>('[role="tabpanel"][hidden]')
  if (panel) document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.click()
  return null
}

interface Target { step: string; setup: boolean; area: Rect | null; button: Rect | null }

const same = (a: Rect | null, b: Rect | null) =>
  a === b || Boolean(a && b && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 1)

/** Suit la zone et son bouton à l'écran, même quand la page défile ou finit de se charger. */
function useTarget(step: TourStep): Target | null {
  const [target, setTarget] = useState<Target | null>(null)
  useEffect(() => {
    if (step.route && window.location.hash !== `#/${step.route}`) window.location.hash = `#/${step.route}`
    const started = Date.now()
    let settled = 0
    const look = () => {
      const ready = !step.route || document.getElementById('contenu')?.dataset.route === step.route
      let area = ready ? reveal(step.area) : null
      let button = area && step.button ? (area.matches(step.button) ? area : shown(step.button, area)) : null
      // Le bouton se cherche dans sa zone seulement : ailleurs, on trouverait celui de la bulle.
      const missing = step.setup && !button && (!area || step.setup.area === step.area)
      const setup = Boolean(ready && missing && Date.now() - started > SETUP_MS)
      if (setup && step.setup) {
        area = reveal(step.setup.area)
        button = area && shown(step.setup.button, area)
      } else if (missing && Date.now() - started < GIVE_UP_MS) return
      const main = button ?? area
      // La page bouge encore un peu au chargement : on recale les premières fois, puis on la laisse
      // défiler librement.
      if (area && main && settled < 5) {
        settled++
        const fits = area.offsetHeight < window.innerHeight * 0.6
        // Le menu reste en place : inutile de faire bouger la page derrière lui.
        const block = area.closest('.sidebar') ? 'nearest' : 'center'
        ;(fits ? area : main).scrollIntoView({ block, inline: 'nearest', behavior: 'instant' })
      }
      if (!area && Date.now() - started < GIVE_UP_MS) return
      const next: Target = { step: step.id, setup: setup && area !== null, area: area && rectOf(area), button: button && rectOf(button) }
      setTarget((t) => (t && t.step === next.step && t.setup === next.setup && same(t.area, next.area) && same(t.button, next.button) ? t : next))
    }
    const id = setInterval(look, LOOK_MS)
    window.addEventListener('scroll', look, true)
    window.addEventListener('resize', look)
    return () => {
      clearInterval(id)
      window.removeEventListener('scroll', look, true)
      window.removeEventListener('resize', look)
    }
  }, [step])
  return target
}

/** Le petit dessin de la bulle ; sans animation, on montre directement sa dernière image. */
function Drawing({ frames }: { frames: readonly string[] }) {
  const { motion } = usePrefs()
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  const moving = motion && !still
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!moving) return
    const id = setInterval(() => setN((v) => v + 1), FRAME_MS)
    return () => clearInterval(id)
  }, [moving])
  // La dernière image reste deux temps de plus : c'est elle qui explique.
  const i = moving ? Math.min(n % (frames.length + 2), frames.length - 1) : frames.length - 1
  return <pre className="tour-drawing" aria-hidden>{frames[i]}</pre>
}

const box = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h })

export function Tour({ steps }: { steps: TourStep[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [i, setI] = useState(0)
  const [size, setSize] = useState({ w: 360, h: 320 })
  const step = steps[i]
  const target = useTarget(step)
  const last = i === steps.length - 1

  useEffect(() => {
    closeMenuEditing(true) // le menu en cours de rangement n'a plus ses liens
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  useEffect(() => next.current?.focus({ preventScroll: true }), [i])
  useEffect(() => {
    const el = bubble.current
    if (!el) return
    const measure = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }))
    measure.observe(el)
    return () => measure.disconnect()
  }, [])

  const quit = () => showGuide(null)
  const go = (d: 1 | -1) => (d === 1 && last ? quit() : setI(Math.max(0, i + d)))

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation() // Ctrl+K et les autres raccourcis de la page attendent la fin de la visite
    if (e.key === 'ArrowRight' && !last) go(1)
    if (e.key === 'ArrowLeft') go(-1)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') e.preventDefault()
  }

  const screen = { w: window.innerWidth, h: window.innerHeight }
  const found = target?.step === step.id
  const area = target?.area ? visible(target.area, screen, 8) : null
  const button = target?.button ? visible(target.button, screen, 5) : null
  const spot = placeBubble(area, button, size, screen)

  return (
    <dialog ref={dialog} className="tour" aria-labelledby="tour-title" onCancel={(e) => { e.preventDefault(); quit() }} onKeyDown={onKeyDown}>
      <div className={`tour-light ${area ? '' : 'is-off'}`} style={area ? box(area) : undefined} />
      {found && button && <div key={step.id} className="tour-ring" style={box(button)} />}
      <div ref={bubble} className={`tour-bubble ${found ? 'is-in' : ''}`} style={{ left: spot.x, top: spot.y }}>
        <Drawing key={step.id} frames={step.frames} />
        <div aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <p>{found && target.setup && step.setup ? step.setup.text : step.text}</p>
        </div>
        <div className="tour-foot">
          <span className="tour-dots" role="img" aria-label={`Étape ${i + 1} sur ${steps.length}`}>
            {steps.map((s, n) => <i key={s.id} className={n === i ? 'is-on' : ''} />)}
          </span>
          {!last && <button type="button" className="linklike" onClick={quit}>Quitter</button>}
          {i > 0 && <button type="button" className="button button-sm" onClick={() => go(-1)}>Retour</button>}
          <button ref={next} type="button" className="button button-sm button-primary" onClick={() => go(1)}>{last ? 'C’est parti' : 'Suivant'}</button>
        </div>
      </div>
    </dialog>
  )
}
