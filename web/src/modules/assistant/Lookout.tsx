// L'assistant : la hune du logo, plantée dans une mer en caractères ASCII. Ses trois pièces (haut du
// mât, plateforme, bas du mât) sont celles de public/favicon.svg ; deux yeux dans la plateforme.
//
// Ses états disent où en est Hune : il se balance (rien à faire), regarde le champ (tu écris), balaie
// l'horizon avec sa lumière (il cherche), saute (c'est fait), fait non de la tête (raté).
// Léger exprès : 15 images par seconde au plus, une trentaine de textes par image, rien quand on ne le voit pas.
import { useEffect, useRef } from 'react'
import { usePrefs } from '../../core/prefs'

export type Mood = 'idle' | 'listen' | 'think' | 'happy' | 'sorry'

const FRAME_MS = 1000 / 15
const SWEEP_MS = 3600
/** Hauteur de l'horizon, en part de la hauteur */
const HORIZON = 0.66
/** Du plus discret au plus visible : un seul appel de dessin par ligne et par force */
const ALPHAS = [0.12, 0.3, 0.55, 0.95]
const WAVES = ' .·-~='

/** Force de la vague en un point, entre -1 et 1. Les lignes du bas, plus proches, bougent plus. */
const swell = (x: number, row: number, t: number) =>
  Math.sin(x * (0.16 - row * 0.008) + t * 0.0011 + row * 1.7) * 0.6 + Math.sin(x * 0.053 - t * 0.0007 + row * 0.9) * 0.4

export function Lookout({ mood, small }: { mood: Mood; small: boolean }) {
  const { motion, ascii } = usePrefs()
  const scene = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  // Lu à chaque image, sans relancer la mer quand l'humeur change
  const feeling = useRef(mood)
  const since = useRef(0)
  useEffect(() => {
    feeling.current = mood
    since.current = performance.now()
  }, [mood])

  useEffect(() => {
    const box = scene.current
    const ctx = canvas.current?.getContext('2d')
    if (!box || !canvas.current || !ctx) return
    const el = canvas.current
    const still = !motion || matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let last = -FRAME_MS
    let visible = true
    let pointer: { x: number; y: number } | null = null

    /** Où il regarde, de -1 à 1 */
    const look = (x: number, y: number) => {
      box.style.setProperty('--look-x', x.toFixed(2))
      box.style.setProperty('--look-y', y.toFixed(2))
    }

    function draw(t: number) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
        el.width = Math.round(w * ratio)
        el.height = Math.round(h * ratio)
      }
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx!.clearRect(0, 0, w, h)
      const styles = getComputedStyle(box!)
      const mood = feeling.current
      const age = t - since.current
      const sweep = Math.sin((age / SWEEP_MS) * Math.PI * 2)
      const horizon = h * HORIZON
      const cx = w / 2

      if (mood === 'think') look(sweep, 0.15)
      else if (mood === 'listen') look(0, 1)
      else if (pointer) {
        const r = box!.getBoundingClientRect()
        const [dx, dy] = [pointer.x - (r.left + r.width / 2), pointer.y - (r.top + r.height * 0.4)]
        look(Math.max(-1, Math.min(1, dx / 380)), Math.max(-1, Math.min(1, dy / 300)))
      } else look(Math.sin(t / 2600) * 0.5, 0)

      ctx!.fillStyle = styles.color
      if (!ascii) return
      ctx!.font = `13px ${styles.getPropertyValue('--ascii')}`
      ctx!.textBaseline = 'top'
      const step = ctx!.measureText('~').width || 8
      const line = 14
      const columns = Math.ceil(w / step) + 1
      const rows = Math.ceil((h - horizon) / line)
      const beam = cx + sweep * w * 0.42

      // La lumière : un cône de la plateforme vers l'eau
      if (mood === 'think') {
        const from = horizon - h * 0.36
        const light = ctx!.createLinearGradient(cx, from, beam, h)
        light.addColorStop(0, styles.color)
        light.addColorStop(1, 'transparent')
        ctx!.globalAlpha = 0.13 * Math.min(1, age / 400)
        ctx!.fillStyle = light
        ctx!.beginPath()
        ctx!.moveTo(cx - 6, from)
        ctx!.lineTo(cx + 6, from)
        ctx!.lineTo(beam + w * 0.1, h)
        ctx!.lineTo(beam - w * 0.1, h)
        ctx!.fill()
        ctx!.fillStyle = styles.color
      }

      for (let row = 0; row < rows; row++) {
        const layers = ALPHAS.map(() => '')
        for (let c = 0; c < columns; c++) {
          const x = c * step
          const side = Math.abs(x - cx)
          let v = swell(c, row, t) * (mood === 'listen' ? 1.25 : 1)
          // Le mât fend l'eau : un peu d'écume autour, et un rond qui s'élargit quand c'est fait
          v += Math.max(0, 1 - side / 46) * 0.7 * Math.cos(side * 0.14 - t * 0.004)
          if (mood === 'happy') v += Math.max(0, 1 - Math.abs(side - age * 0.32) / 34) * 1.6 * Math.max(0, 1 - age / 1800)
          const lit = mood === 'think' ? Math.max(0, 1 - Math.abs(x - beam) / (w * 0.05 + row * 9)) : 0
          const char = WAVES[Math.max(0, Math.min(WAVES.length - 1, Math.floor((v + 0.95) * 2.8)))]
          // Les bords s'effacent, pour que la mer n'ait pas l'air découpée
          const edge = Math.min(1, (w / 2 - side) / (w * 0.3))
          const force = Math.min(3, Math.floor(edge * (1.2 + (v > 0.4 ? 1 : 0) + lit * 2.2)))
          for (let i = 0; i < layers.length; i++) layers[i] += force === i ? char : ' '
        }
        layers.forEach((text, i) => {
          if (!text.trim()) return
          ctx!.globalAlpha = ALPHAS[i]
          ctx!.fillText(text, 0, horizon + row * line)
        })
      }
      ctx!.globalAlpha = 1
    }

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      if (!visible || t - last < FRAME_MS) return
      last = t
      draw(t)
    }
    const redraw = () => draw(still ? 4000 : performance.now())
    const follow = (e: PointerEvent) => { pointer = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null }
    const resize = new ResizeObserver(redraw)
    resize.observe(el)
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    seen.observe(el)
    // La police des dessins peut arriver après la première image.
    void document.fonts?.load('13px "Hune ASCII"').then(redraw)
    if (!still) {
      raf = requestAnimationFrame(loop)
      window.addEventListener('pointermove', follow, { passive: true })
    }
    return () => {
      cancelAnimationFrame(raf)
      resize.disconnect()
      seen.disconnect()
      window.removeEventListener('pointermove', follow)
    }
  }, [motion, ascii])

  return (
    <div ref={scene} className={`lookout ${small ? 'is-small' : ''}`} data-mood={mood} aria-hidden>
      <canvas ref={canvas} />
      <svg viewBox="20 20 216 236">
        <g className="lookout-sway">
          <rect className="lookout-top" x="116" y="36" width="24" height="34" rx="8" />
          <g className="lookout-platform">
            <path d="M44 82H212L180 140H76Z" />
            <g className="lookout-eyes">
              {mood === 'happy' ? (
                <path className="lookout-smile" d="M93 116q10-15 20 0M143 116q10-15 20 0" />
              ) : (
                <>
                  <rect x="97" y="98" width="13" height="25" rx="6.5" />
                  <rect x="146" y="98" width="13" height="25" rx="6.5" />
                </>
              )}
            </g>
          </g>
          <rect className="lookout-bottom" x="116" y="152" width="24" height="110" rx="8" />
        </g>
      </svg>
    </div>
  )
}
