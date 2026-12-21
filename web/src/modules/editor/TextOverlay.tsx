// Aperçu des textes posé sur le lecteur : mêmes polices, tailles et positions que la vidéo
// finale (libass, image de 1920 × 1080 mise à l'échelle de la zone de l'image).
import { useEffect, useState, type CSSProperties, type RefObject } from 'react'
import type { EditorText } from '../../core/types'
import { cssFamily, fontOf, SIZES } from './fonts'
import { textAt } from './segments'

interface Rect { left: number; top: number; width: number; height: number }

/** Zone où l'image est vraiment dessinée dans l'élément (la vidéo garde ses proportions). */
function useContentRect(ref: RefObject<HTMLElement | null>) {
  const [rect, setRect] = useState<Rect | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight
      const v = el as HTMLVideoElement
      const ratio = v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9
      const cw = Math.min(w, h * ratio), ch = cw / ratio
      setRect({ left: el.offsetLeft + (w - cw) / 2, top: el.offsetTop + (h - ch) / 2, width: cw, height: ch })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('loadedmetadata', measure)
    return () => { ro.disconnect(); el.removeEventListener('loadedmetadata', measure) }
  }, [ref])
  return rect
}

/** Le style CSS qui imite le rendu de libass pour ce texte, à l'échelle k (pixels par pixel « 1080p »). */
function textCss(t: EditorText, k: number): CSSProperties {
  const ass = SIZES.find((s) => s.id === t.size)?.px ?? 64
  const fontSize = ass * fontOf(t.font).em * k
  const css: CSSProperties = { fontFamily: cssFamily(t.font), fontSize, color: t.color, lineHeight: 1.15 }
  if (t.style === 'outline') {
    // contour dessiné sous le texte (voir Outlined) : la moitié du trait déborde, d'où × 2
    css.WebkitTextStroke = `${Math.round(ass * 0.07) * k * 2}px #000`
  } else if (t.style === 'box') {
    const pad = Math.round(ass * 0.2) * k
    Object.assign(css, { background: 'rgba(0,0,0,.75)', padding: `${pad * 0.5}px ${pad}px`, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' })
  } else if (t.style === 'shadow') {
    const d = Math.round(ass * 0.06) * k
    css.textShadow = `${d}px ${d}px 0 rgba(0,0,0,.5)`
  }
  return css
}

/** Position d'un texte : 1 à 9 comme le pavé numérique, avec les mêmes marges que l'export. */
function place(pos: number): CSSProperties {
  const col = (pos - 1) % 3, row = Math.floor((pos - 1) / 3) // row 0 = bas
  const x = [5, 50, 95][col], y = [92.04, 50, 7.96][row]
  return {
    left: `${x}%`, top: `${y}%`, textAlign: (['left', 'center', 'right'] as const)[col],
    transform: `translate(${[0, -50, -100][col]}%, ${[-100, -50, 0][row]}%)`,
  }
}

export function TextOverlay({ target, texts, time, selected, replay }: {
  target: RefObject<HTMLElement | null>; texts: EditorText[]; time: number; selected: number | null; replay: number
}) {
  const rect = useContentRect(target)
  if (!rect) return null
  const k = rect.height / 1080
  return (
    <div className="text-overlay" style={rect} aria-hidden>
      {texts.map((t, i) => {
        const on = i === selected || textAt(t, time)
        if (!on) return null
        return (
          <div key={`${i}-${on}-${i === selected ? replay : 0}-${t.anim}`} className={`text-item${i === selected ? ' is-selected' : ''}`} style={{ ...place(t.pos), maxWidth: rect.width * 0.9 }}>
            <div className={`text-anim anim-${t.anim}`}>
              {t.style === 'outline' ? (
                <span className="text-outlined">
                  <span style={textCss(t, k)}>{t.text || ' '}</span>
                  <span className="text-fill" style={{ ...textCss(t, k), WebkitTextStroke: 0 }}>{t.text || ' '}</span>
                </span>
              ) : <span style={textCss(t, k)}>{t.text || ' '}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
