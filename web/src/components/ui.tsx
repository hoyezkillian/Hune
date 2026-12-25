// Composants d'interface de l'outil : mélange de la DA d'Hermes (cartes arrondies, en-tête daté)
// et de celle du portfolio (couleurs, accent vert, touches de terminal).
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { levelFor } from '../core/format'
import type { Term } from '../core/glossary'
import type { Status } from '../core/types'
import { CardLook } from './cardLook'
import { Help } from './Help'

/** Heure qui avance toute seule */
function useNow(intervalMs = 15_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

/** Haut de page : le titre et ce qu'on y gagne à gauche ; l'heure, la date et les réglages de la page à droite */
export function PageHero({ title, who, intro, aside }: { title: string; who?: string; intro?: string; aside?: ReactNode }) {
  const now = useNow()
  return (
    <header className="page-head">
      <div>
        <h1>{title}{who && <span className="page-who">{who}</span>}</h1>
        {intro && <p className="page-intro">{intro}</p>}
      </div>
      <div className="page-tools">
        {aside}
        <p className="page-now">
          <time className="clock" dateTime={now.toISOString()}>
            {now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
          </time>
          <span className="cap">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </p>
      </div>
    </header>
  )
}

/** Carte avec en-tête : titre à gauche, lien ou action à droite (comme « Calendrier … Agenda » sur Hermes) */
export function Card({ title, help, action, children, className = '', flush = false, anchor }: {
  title?: string
  /** Terme expliqué par la bulle « ? » à côté du titre */
  help?: Term
  action?: ReactNode
  children: ReactNode
  className?: string
  flush?: boolean
  /** Repère pour y être emmené par la recherche (core/goto.ts) */
  anchor?: string
}) {
  const look = useContext(CardLook)
  return (
    <section className={`card ${className}`} data-anchor={anchor}>
      {title && !look.bare && (
        <header className="card-head">
          <div className="card-title"><h2>{look.title ?? title}</h2>{help && <Help term={help} />}</div>
          {action && <div className="card-action">{action}</div>}
        </header>
      )}
      <div className={flush ? 'card-body flush' : 'card-body'}>{children}</div>
    </section>
  )
}

/** Ancien nom : une "section" est désormais une carte */
export const Block = ({ label, action, children, className }: { label: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <Card title={label} action={action} className={className}>{children}</Card>
)

export function StatusDot({ status, label }: { status: Status; label?: ReactNode }) {
  return (
    <span className={`status status-${status}`}>
      <span className="dot" aria-hidden />
      {label}
    </span>
  )
}

export function Meter({ percent, label }: { percent: number; label?: string }) {
  const level = levelFor(percent)
  return (
    <div className="meter" role="meter" aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`meter-fill fill-${level}`} style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  )
}

export function Sparkline({ values, max = 100, height = 48 }: { values: number[]; max?: number; height?: number }) {
  const w = 200
  const step = w / Math.max(1, values.length - 1)
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * height).toFixed(1)}`)
  const line = `M${pts.join(' L')}`
  const area = `${line} L${w},${height} L0,${height} Z`
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" aria-hidden>
      <path d={area} className="spark-area" />
      <path d={line} className="spark-line" />
    </svg>
  )
}

/** Rangée de chiffres clés */
export function Boxes({ children }: { children: ReactNode; cols?: number }) {
  return <div className="stats">{children}</div>
}

export function Stat({ label, help, value, sub, status }: { label: string; help?: Term; value: ReactNode; sub?: ReactNode; status?: Status }) {
  return (
    <div className={`card stat ${status ? `stat-${status}` : ''}`}>
      <span className="stat-label">{status && <span className="dot" aria-hidden />}{label}{help && <Help term={help} />}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  )
}
