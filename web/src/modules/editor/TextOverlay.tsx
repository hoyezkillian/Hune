// Aperçu des textes posé sur le lecteur : mêmes polices, tailles et positions que la vidéo
// finale (libass, image de 1920 × 1080 mise à l'échelle de la zone de l'image).
// Comme sur Canva : on glisse un texte pour le placer, on tire son coin pour l'agrandir.
import { useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react'
import { subRect, useContentRect } from './useContentRect'
import type { EditorCaption, EditorCaptionStyle, EditorRect, EditorText } from '../../core/types'
import { captionAt } from './captions'
import { cssFamily, fontOf, textPx } from './fonts'
import { isFramed, textAt } from './segments'

/** Le style CSS qui imite le rendu de libass pour ce texte, à l'échelle k (pixels par pixel « 1080p »). */
type Look = Pick<EditorText, 'font' | 'size' | 'color' | 'style' | 'px'>

function textCss(t: Look, k: number): CSSProperties {
  const ass = textPx(t)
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

/** Position d'un texte : libre (centre en fractions), ou 1 à 9 comme le pavé numérique, avec les mêmes marges que l'export. */
function place(t: EditorText): CSSProperties {
  if (t.at) return { left: `${t.at.x * 100}%`, top: `${t.at.y * 100}%`, textAlign: 'center', transform: 'translate(-50%, -50%)' }
  const pos = t.pos
  const col = (pos - 1) % 3, row = Math.floor((pos - 1) / 3) // row 0 = bas
  const x = [5, 50, 95][col], y = [92.04, 50, 7.96][row]
  return {
    left: `${x}%`, top: `${y}%`, textAlign: (['left', 'center', 'right'] as const)[col],
    transform: `translate(${[0, -50, -100][col]}%, ${[-100, -50, 0][row]}%)`,
  }
}

/** Un texte avec contour : le contour est dessiné dessous, le texte plein par-dessus. */
function Styled({ look, k, children }: { look: Look; k: number; children: React.ReactNode }) {
  if (look.style !== 'outline') return <span style={textCss(look, k)}>{children}</span>
  return (
    <span className="text-outlined">
      <span style={textCss(look, k)}>{children}</span>
      <span className="text-fill" style={{ ...textCss(look, k), WebkitTextStroke: 0 }}>{children}</span>
    </span>
  )
}

// Position des sous-titres, comme anchor() de captions.go.
function captionPlace(pos: EditorCaptionStyle['pos'], vertical: boolean): CSSProperties {
  if (pos === 'top') return { left: '50%', top: '11.1%', transform: 'translate(-50%, 0)' }
  if (pos === 'middle') return { left: '50%', top: '57.4%', transform: 'translate(-50%, -50%)' }
  return { left: '50%', top: vertical ? '78%' : '87%', transform: 'translate(-50%, -100%)' }
}

function CaptionView({ captions, style, time, k, width, vertical }: { captions: EditorCaption[]; style: EditorCaptionStyle; time: number; k: number; width: number; vertical: boolean }) {
  const now = captionAt(captions, time)
  if (!now) return null
  const { cap, word } = now
  let body: React.ReactNode = cap.text
  if (style.mode === 'word' && cap.words.length) {
    const w = cap.words[Math.max(word, 0)]
    return (
      <div className="text-item" style={{ ...captionPlace(style.pos, vertical), textAlign: 'center', maxWidth: width * 0.9 }}>
        <div key={w.start} className="text-anim anim-pop"><Styled look={style} k={k}>{w.text}</Styled></div>
      </div>
    )
  }
  if (style.mode === 'karaoke' && cap.words.length) {
    body = cap.words.map((w, i) => (
      <span key={i} className={i === word ? 'caption-hl' : undefined} style={i === word ? { color: style.highlight } : undefined}>{i ? ' ' : ''}{w.text}</span>
    ))
  }
  return (
    <div className="text-item" style={{ ...captionPlace(style.pos, vertical), textAlign: 'center', maxWidth: width * 0.9 }}>
      <Styled look={style} k={k}>{body}</Styled>
    </div>
  )
}

const SNAP = 0.02 // aimant vers le centre de l'image, en fraction

export function TextOverlay({ target, texts, time, selected, replay, captions, captionStyle, format, crop, editable, onSelect, onChange }: {
  target: RefObject<HTMLElement | null>; texts: EditorText[]; time: number; selected: number | null; replay: number
  captions: EditorCaption[]; captionStyle: EditorCaptionStyle; format: string; crop: EditorRect | null; editable: boolean
  onSelect: (i: number) => void; onChange: (i: number, patch: Partial<EditorText>) => void
}) {
  const full = useContentRect(target)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ i: number; mode: 'move' | 'size'; dx: number; dy: number; cx: number; cy: number; dist: number; px: number } | null>(null)
  const [guides, setGuides] = useState({ x: false, y: false })
  if (!full) return null
  // Hors 16:9, l'aperçu se pose dans le cadre de l'image finale (tailles rapportées à 1080 de large).
  const rect = subRect(full, format, crop)
  const k = isFramed(format) ? rect.width / 1080 : rect.height / 1080

  // Saisir un texte (pour le déplacer) ou son coin (pour l'agrandir).
  const grab = (e: PointerEvent<HTMLElement>, i: number, mode: 'move' | 'size') => {
    if (!editable || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onSelect(i)
    const item = (e.currentTarget.closest('.text-item') as HTMLElement).getBoundingClientRect()
    const cx = item.left + item.width / 2, cy = item.top + item.height / 2
    drag.current = { i, mode, dx: e.clientX - cx, dy: e.clientY - cy, cx, cy, dist: Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy)), px: textPx(texts[i]) }
    // Suivi de la souris sur toute la page, même si elle sort de l'image.
    const stop = () => { drop(); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const move = (e: globalThis.PointerEvent) => {
    const d = drag.current
    if (!d || !box.current) return
    if (d.mode === 'size') {
      const px = Math.round(Math.min(400, Math.max(12, (d.px * Math.hypot(e.clientX - d.cx, e.clientY - d.cy)) / d.dist)))
      onChange(d.i, { px })
      return
    }
    const r = box.current.getBoundingClientRect()
    let x = (e.clientX - d.dx - r.left) / r.width, y = (e.clientY - d.dy - r.top) / r.height
    const sx = Math.abs(x - 0.5) < SNAP, sy = Math.abs(y - 0.5) < SNAP
    if (sx) x = 0.5
    if (sy) y = 0.5
    setGuides({ x: sx, y: sy })
    const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000
    onChange(d.i, { at: { x: c(x), y: c(y) } })
  }
  const drop = () => { drag.current = null; setGuides({ x: false, y: false }) }

  return (
    <div ref={box} className={`text-overlay${editable ? ' is-editable' : ''}`} style={rect}>
      {guides.x && <span className="snap-guide snap-x" />}
      {guides.y && <span className="snap-guide snap-y" />}
      {texts.map((t, i) => {
        const on = i === selected || textAt(t, time)
        if (!on) return null
        return (
          <div key={`${i}-${on}-${i === selected ? replay : 0}-${t.anim}`} className={`text-item is-text${i === selected ? ' is-selected' : ''}`} style={{ ...place(t), maxWidth: rect.width * 0.9 }}
            title={editable ? 'Glisse pour déplacer' : undefined} onPointerDown={(e) => grab(e, i, 'move')}>
            <div className={`text-anim anim-${t.anim}`}><Styled look={t} k={k}>{t.text || ' '}</Styled></div>
            {editable && i === selected && <span className="text-handle" title="Tire pour agrandir" onPointerDown={(e) => grab(e, i, 'size')} />}
          </div>
        )
      })}
      {captions.length > 0 && <CaptionView captions={captions} style={captionStyle} time={time} k={k} width={rect.width} vertical={rect.height > rect.width} />}
    </div>
  )
}
