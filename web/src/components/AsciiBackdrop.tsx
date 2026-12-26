// Décor en caractères ASCII derrière une page de l'outil (baie serveur, cadenas…).
// Purement décoratif : caché aux lecteurs d'écran, très peu contrasté, et ignoré par la souris.
// Le caractère ● devient une petite LED qui clignote ; `speed` accélère le clignotement
// (on s'en sert pour faire "travailler" la baie quand le CPU monte).
import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { translated } from './wordsArt'

const LED = '●'

/** Délai pseudo-aléatoire mais stable d'un rendu à l'autre (pas de Math.random) */
const delay = (line: number, col: number) => ((line * 7 + col * 13) % 23) / 10

/** Le dessin passe-t-il sous le titre, la phrase ou les réglages de la page ? */
function covers(pre: HTMLElement, head: Element) {
  const box = pre.getBoundingClientRect()
  const right = box.right - parseFloat(getComputedStyle(pre).paddingRight) * (box.width / (pre.offsetWidth || 1))
  const range = document.createRange()
  return [...head.querySelectorAll('h1, .page-intro, .page-tools > *')].some(el => {
    range.selectNodeContents(el)
    return [...range.getClientRects()].some(r => r.width > 0 && r.top < box.bottom && Math.min(r.right, right) - Math.max(r.left, box.left) > 4)
  })
}

/** Cache le dessin quand la place manque (petite fenêtre, texte « grand », longue phrase) : jamais sous un texte. */
function useRoom() {
  const pre = useRef<HTMLPreElement>(null)
  useLayoutEffect(() => {
    const el = pre.current
    const head = el?.parentElement?.parentElement?.querySelector('.page-head')
    if (!el || !head) return
    const check = () => { el.style.visibility = covers(el, head) ? 'hidden' : '' }
    check()
    const seen = new ResizeObserver(check)
    seen.observe(head)
    seen.observe(el)
    for (const child of head.children) seen.observe(child)
    return () => seen.disconnect()
  }, [])
  return pre
}

export function AsciiBackdrop({ art, speed = 1, className = '' }: { art: string[]; speed?: number; className?: string }) {
  const pre = useRoom()
  return (
    <div className={`ascii-backdrop ${className}`} aria-hidden style={{ '--led-speed': `${(1.6 / Math.max(0.2, speed)).toFixed(2)}s` } as CSSProperties}>
      <pre ref={pre}>
        {art.map((line, li) => {
          const parts = translated(line).split(LED)
          return (
            <span key={li}>
              {parts.map((p, pi) => (
                <span key={pi}>
                  {p}
                  {pi < parts.length - 1 && <i className="led" style={{ animationDelay: `${delay(li, pi)}s` }}>{LED}</i>}
                </span>
              ))}
              {'\n'}
            </span>
          )
        })}
      </pre>
    </div>
  )
}
