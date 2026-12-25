import { isLive } from '../../core/api'
import type { Done } from './useTidyUp'

export function TidyReportBox({ done }: { done: Done | null }) {
  if (!done) return null
  return (
    <div className={`notice tidy-report accent-${done.ok ? 'ok' : 'warning'}`} role="status">
      {done.lines.map((l) => <span key={l}>{l}</span>)}
      {!isLive && <span className="muted small">Démo : rien n’a bougé sur ton PC.</span>}
    </div>
  )
}
