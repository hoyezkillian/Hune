import { useState } from 'react'
import { Card } from '../../components/ui'
import { FullVersionNote } from '../../components/FullVersion'
import { isStore } from '../../core/edition'
import type { FPSStatus, GameSession, SessionStats } from '../../core/types'
import { comfort, duration, when } from './sessions'

const days = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim']

/** Toutes les mesures d'une partie, pour qui veut le détail. */
function details(s: GameSession) {
  const parts: string[] = []
  if (s.fpsAvg !== null) parts.push(`${Math.round(s.fpsAvg)} images/s en moyenne`)
  if (s.fpsLow !== null) parts.push(`${Math.round(s.fpsLow)} dans les pires moments`)
  parts.push(`processeur ${Math.round(s.cpuAvg)} % (max ${Math.round(s.cpuMax)})`)
  if (s.gpuAvg !== null) parts.push(`carte graphique ${Math.round(s.gpuAvg)} %`)
  if (s.gpuTempMax !== null) parts.push(`${Math.round(s.gpuTempMax)} °C max`)
  parts.push(`mémoire ${Math.round(s.ramMax)} %`)
  return parts.join(' · ')
}

/** Parties détectées toutes seules par l'agent, avec la charge du PC pendant le jeu. */
/** Pourquoi les FPS manquent, quand une partie tourne. */
const fpsHint: Partial<Record<FPSStatus['state'], string>> = {
  installing: 'Préparation de la mesure des images par seconde…',
  needs_admin: 'Pour savoir si ton jeu est fluide, relance Hune en admin (page HUNE Security).',
  no_process: 'Images par seconde indisponibles pour ce jeu.',
}

export function SessionsCard({ sessions, current, stats, fps, onSelect }: {
  fps: FPSStatus
  sessions: GameSession[]
  current: GameSession | null
  stats: SessionStats
  onSelect: (appId: number) => void
}) {
  const [all, setAll] = useState(false)
  const [now] = useState(() => new Date()) // heure d’ouverture de la page : assez précis pour « hier »
  const today = (now.getDay() + 6) % 7
  const top = Math.max(60, ...stats.daysMinutes)
  const past = sessions.filter((s) => !s.live)
  const shown = all ? past : past.slice(0, 6)

  return (
    <Card
      anchor="sessions" title="Tes parties"
      help="fps"
      className="mt"
      action={<span className="muted small">cette semaine : <b>{duration(stats.weekMinutes)}</b> · {stats.weekSessions} partie{stats.weekSessions > 1 ? 's' : ''}</span>}
    >
      {current && (
        <button type="button" className="session-now rowbtn" onClick={() => onSelect(current.appId)}>
          <span><span className="status-dot" aria-hidden /><b>En jeu : {current.name}</b> <span className="muted">depuis {duration(current.minutes)}</span></span>
          <span className="muted small">{comfort(current)}</span>
        </button>
      )}
      {current && fps.state === 'needs_admin' && <FullVersionNote>Les images par seconde se mesurent avec la version complète de Hune.</FullVersionNote>}
      {current && !(isStore && fps.state === 'needs_admin') && (fpsHint[fps.state] || fps.state === 'error') && <p className="muted small">{fpsHint[fps.state] ?? `Images par seconde indisponibles : ${fps.message}`}</p>}
      <div className="session-week">
        <div className="week-bars" role="img" aria-label={`Temps de jeu par jour : ${stats.daysMinutes.map((m, i) => `${days[i]} ${duration(m)}`).join(', ')}`}>
          {stats.daysMinutes.map((m, i) => (
            <div key={days[i]} className={`week-bar ${i === today ? 'is-today' : ''}`} title={`${days[i]} : ${duration(m)}`}>
              <span className="week-fill" style={{ height: `${(m / top) * 100}%` }} />
              <span className="week-day">{days[i]}</span>
            </div>
          ))}
        </div>
        {stats.topGame && <p className="muted small">Le plus joué cette semaine : <b>{stats.topGame}</b></p>}
      </div>
      {past.length === 0 ? (
        <p className="empty muted">Lance un jeu : ta partie apparaît ici toute seule.</p>
      ) : (
        <>
          <ul className="items session-list">
            {shown.map((s) => (
              <li key={s.id}>
                <button type="button" className="item-top rowbtn" onClick={() => onSelect(s.appId)}>
                  <span><b>{s.name}</b> <span className="muted small">· {when(s.start, now)}</span></span>
                  <span className="small">{duration(s.minutes)}</span>
                </button>
                <details className="session-detail muted small"><summary>{comfort(s)}</summary>{details(s)}</details>
              </li>
            ))}
          </ul>
          {past.length > 6 && <button type="button" className="linklike small pad" onClick={() => setAll((x) => !x)}>{all ? 'Réduire' : `Voir les ${past.length} parties (30 jours)`}</button>}
        </>
      )}
    </Card>
  )
}
