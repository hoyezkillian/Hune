import type { AlertSettings } from '../../core/types'

/** Urgences seulement, ou aussi les points à surveiller : le même choix pour le téléphone et Discord. */
export function AlertLevel({ value, onChange, busy }: { value: AlertSettings['minSeverity']; onChange: (v: AlertSettings['minSeverity']) => void; busy: boolean }) {
  return (
    <div className="segmented" role="group" aria-label="Problèmes à signaler">
      <button type="button" className={value === 'critical' ? 'is-active' : ''} aria-pressed={value === 'critical'} onClick={() => onChange('critical')} disabled={busy}>Urgences</button>
      <button type="button" className={value === 'warning' ? 'is-active' : ''} aria-pressed={value === 'warning'} onClick={() => onChange('warning')} disabled={busy}>Tout</button>
    </div>
  )
}
