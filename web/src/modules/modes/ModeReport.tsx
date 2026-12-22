import { useEffect, useRef } from 'react'
import { isLive } from '../../core/api'
import { modeInfo, summary } from './modes'
import type { ModeDone } from './useModeRunner'

/** Bilan après le lancement d'un mode : ce qui s'est ouvert, fermé, ou attend une réponse. */
export function ModeReport({ done }: { done: ModeDone | null }) {
  const box = useRef<HTMLDivElement>(null)
  // Sur téléphone, le bouton cliqué peut être loin du bilan : on l'amène à l'écran.
  useEffect(() => { if (done) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [done])
  if (!done) return null
  const s = done.results ? summary(done.results) : { ok: false, lines: [done.error ?? ''] }
  return (
    <div ref={box} className={`notice mode-report accent-${s.ok ? 'ok' : 'warning'}`} role="status">
      <b>Mode {modeInfo[done.id].name}{done.error ? ' : ça n’a pas marché' : s.ok ? ' lancé' : ' lancé, à vérifier'}</b>
      {s.lines.map((l) => <span key={l}>{l}</span>)}
      {!isLive && <span className="muted small">Démo : rien n’a été ouvert ni fermé sur ton PC.</span>}
    </div>
  )
}
