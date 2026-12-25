// Décor en caractères ASCII derrière une page de l'outil (baie serveur, cadenas…).
// Purement décoratif : caché aux lecteurs d'écran, très peu contrasté, et ignoré par la souris.
// Le caractère ● devient une petite LED qui clignote ; `speed` accélère le clignotement
// (on s'en sert pour faire "travailler" la baie quand le CPU monte).
import type { CSSProperties } from 'react'
import { translated } from './wordsArt'

const LED = '●'

/** Délai pseudo-aléatoire mais stable d'un rendu à l'autre (pas de Math.random) */
const delay = (line: number, col: number) => ((line * 7 + col * 13) % 23) / 10

export function AsciiBackdrop({ art, speed = 1, className = '' }: { art: string[]; speed?: number; className?: string }) {
  return (
    <div className={`ascii-backdrop ${className}`} aria-hidden style={{ '--led-speed': `${(1.6 / Math.max(0.2, speed)).toFixed(2)}s` } as CSSProperties}>
      <pre>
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
