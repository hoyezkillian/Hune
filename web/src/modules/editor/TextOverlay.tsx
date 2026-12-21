// Aperçu des textes posé sur le lecteur : mêmes polices, tailles et positions que la vidéo
// finale (libass, image de 1920 × 1080 mise à l'échelle de la zone de l'image).
import type { CSSProperties, RefObject } from 'react'
import { subRect, useContentRect } from './useContentRect'
import type { EditorCaption, EditorCaptionStyle, EditorText } from '../../core/types'
import { captionAt } from './captions'
import { cssFamily, fontOf, SIZES } from './fonts'
import { textAt } from './segments'

/** Le style CSS qui imite le rendu de libass pour ce texte, à l'échelle k (pixels par pixel « 1080p »). */
type Look = Pick<EditorText, 'font' | 'size' | 'color' | 'style'>

function textCss(t: Look, k: number): CSSProperties {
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

export function TextOverlay({ target, texts, time, selected, replay, captions, captionStyle, format }: {
  target: RefObject<HTMLElement | null>; texts: EditorText[]; time: number; selected: number | null; replay: number
  captions: EditorCaption[]; captionStyle: EditorCaptionStyle; format: string
}) {
  const full = useContentRect(target)
  if (!full) return null
  // En vertical ou en carré, l'aperçu se pose dans le cadre de l'image finale (tailles rapportées à 1080 de large).
  const rect = subRect(full, format)
  const k = format === 'vertical' || format === 'square' ? rect.width / 1080 : rect.height / 1080
  return (
    <div className="text-overlay" style={rect} aria-hidden>
      {texts.map((t, i) => {
        const on = i === selected || textAt(t, time)
        if (!on) return null
        return (
          <div key={`${i}-${on}-${i === selected ? replay : 0}-${t.anim}`} className={`text-item${i === selected ? ' is-selected' : ''}`} style={{ ...place(t.pos), maxWidth: rect.width * 0.9 }}>
            <div className={`text-anim anim-${t.anim}`}><Styled look={t} k={k}>{t.text || ' '}</Styled></div>
          </div>
        )
      })}
      {captions.length > 0 && <CaptionView captions={captions} style={captionStyle} time={time} k={k} width={rect.width} vertical={format === 'vertical'} />}
    </div>
  )
}
