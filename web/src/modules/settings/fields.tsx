// Une ligne de réglage et ses choix, partagés par les cartes de la page Réglages.
import type { ReactNode } from 'react'

/** Une ligne de réglage : libellé et explication à gauche, choix à droite. */
export function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <li className="setting">
      <div><b>{label}</b><span className="muted small">{hint}</span></div>
      {children}
    </li>
  )
}

/** Choix en boutons, comme les sélecteurs de machine. */
export function Choice<T extends string | number | boolean>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { value: T; text: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'is-active' : ''} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.text}
        </button>
      ))}
    </div>
  )
}
