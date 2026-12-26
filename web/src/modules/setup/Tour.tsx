// La visite guidée : la page s'assombrit, le vrai bouton est encadré, une bulle dit à quoi il sert.
// Tout est dans un <dialog> natif : la page derrière ne peut pas être cliquée par erreur
// (« Lancer le live »…), le clavier reste dans la bulle, Échap quitte la visite.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { closeMenuEditing } from '../../components/menuEditing'
import { assistantItem } from '../../core/modules'
import { showGuide } from './guide'
import { placeBubble, visible, type Rect } from './place'
import { SceneView } from './SceneView'
import type { TourStep } from './tourSteps'
import './setup.css'

const LOOK_MS = 120
const SETUP_MS = 1000 // le temps de savoir si Steam, Twitch ou OBS est branché
const GIVE_UP_MS = 2500 // une carte peut manquer (Steam absent…) : la bulle passe alors au centre
const GLIDE_MS = 400 // la zone claire glisse vers l'étape suivante, puis colle à la page
// Les touches qui feraient défiler la page derrière
const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']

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

/** Au moins la moitié de la zone est à l'écran : inutile de faire bouger la page. */
const inView = (r: Rect) => {
  const middle = r.y + r.h / 2
  return middle > 0 && middle < window.innerHeight
}

/**
 * Trouve la zone et son bouton, les amène à l'écran, puis ne les montre qu'une fois la page posée :
 * rien ne bouge sous les yeux. Une carte qui finit de se charger plus tard reste suivie.
 */
function useTarget(step: TourStep): Target | null {
  const [target, setTarget] = useState<Target | null>(null)
  useEffect(() => {
    if (step.route && window.location.hash !== `#/${step.route}`) window.location.hash = `#/${step.route}`
    const started = Date.now()
    let settled = 0
    let before: Rect | null = null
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
      // La page bouge encore un peu au chargement : on recale les premières fois, puis seulement si
      // une carte arrivée plus tard a poussé la zone hors de l'écran.
      if (area && main && (settled < 5 || !inView(rectOf(main)))) {
        settled++
        const fits = area.offsetHeight < window.innerHeight * 0.6
        // Le menu et la barre du haut restent en place : inutile de faire bouger la page derrière lui.
        const block = area.closest('.sidebar, .topbar') ? 'nearest' : 'center'
        ;(fits ? area : main).scrollIntoView({ block, inline: 'nearest', behavior: 'instant' })
        // Sur un téléphone, la bulle prend tout le haut : le bouton descend un peu pour rester visible.
        if (block === 'center' && window.innerWidth < 700) window.scrollBy({ top: -window.innerHeight * 0.15, behavior: 'instant' })
      }
      if (!area && Date.now() - started < GIVE_UP_MS) return
      const next: Target = { step: step.id, setup: setup && area !== null, area: area && rectOf(area), button: button && rectOf(button) }
      const still = same(before, next.button ?? next.area)
      before = next.button ?? next.area
      if (!still && Date.now() - started < GIVE_UP_MS) return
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

const box = (r: Rect): CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h })

export function Tour({ steps, onTry }: { steps: readonly TourStep[]; /** Visite de l'Assistant : écrit la phrase dans son champ, sans l'envoyer */ onTry?: (phrase: string) => void }) {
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
  // La page reste immobile pendant la visite : la faire défiler décalait le cadre et la bulle, et
  // cachait le bouton expliqué. La bulle, elle, défile encore sur un petit écran.
  useEffect(() => {
    const el = dialog.current
    const hold = (e: Event) => {
      const b = bubble.current
      if (!(b && b.scrollHeight > b.clientHeight && b.contains(e.target as Node))) e.preventDefault()
    }
    el?.addEventListener('wheel', hold, { passive: false })
    el?.addEventListener('touchmove', hold, { passive: false })
    return () => {
      el?.removeEventListener('wheel', hold)
      el?.removeEventListener('touchmove', hold)
    }
  }, [])
  const arrived = target?.step
  const [landed, setLanded] = useState<string>()
  useEffect(() => {
    const id = setTimeout(() => setLanded(arrived), GLIDE_MS)
    return () => clearTimeout(id)
  }, [arrived])
  useEffect(() => {
    const el = bubble.current
    if (!el) return
    const measure = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }))
    measure.observe(el)
    return () => measure.disconnect()
  }, [])

  const quit = () => showGuide(null)
  const attempt = (phrase: string) => { quit(); onTry?.(phrase) }
  const go = (d: 1 | -1) => (d === 1 && last ? quit() : setI(Math.max(0, i + d)))

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation() // Ctrl+K et les autres raccourcis de la page attendent la fin de la visite
    if (scrollKeys.includes(e.key)) {
      e.preventDefault()
      const by = { ArrowUp: -60, ArrowDown: 60, PageUp: -240, PageDown: 240, Home: -9999, End: 9999 }[e.key]
      bubble.current?.scrollBy(0, by ?? 0)
    }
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
      <div className={`tour-light ${area ? '' : 'is-off'} ${landed === arrived ? '' : 'is-gliding'}`} style={area ? box(area) : undefined} />
      {found && button && <div key={step.id} className="tour-ring" style={box(button)} />}
      <div ref={bubble} className={`tour-bubble ${found ? 'is-in' : ''}`} style={{ left: spot.x, top: spot.y }}>
        <SceneView key={step.id} id={step.id} />
        <div aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <p>{found && target.setup && step.setup ? step.setup.text : step.text}</p>
          {step.say && !(found && target.setup) && (
            <p className="tour-say">{assistantItem.icon}<span>{onTry ? 'Dis-lui :' : step.id === 'assistant' ? 'Essaie par exemple :' : 'Ou dis à l’Assistant :'} <b>{step.say}</b></span>
              {onTry && <button type="button" className="button button-sm" onClick={() => attempt(step.say!)}>L’essayer</button>}
            </p>
          )}
          {step.says && onTry && (
            <div className="tour-says">{step.says.map((say) => <button key={say} type="button" className="button button-sm" onClick={() => attempt(say)}>{say}</button>)}</div>
          )}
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
