import { mark } from '../../core/format'
import { useState } from 'react'
import { Card } from '../../components/ui'
import { isLive, useHistory } from '../../core/api'
import { EventList } from './EventList'

// Historique : les événements que l'agent a gardés en base (SQLite), jusqu'à 90 jours.
// Le journal du système ne remonte qu'à 24 h ; ici on voit les tendances plus longues.

const ranges = [
  { days: 1, label: '24 h' },
  { days: 7, label: '7 j' },
  { days: 30, label: '30 j' },
  { days: 90, label: '90 j' },
]

const severities = [
  { value: 'all', label: 'Tout' },
  { value: 'alerts', label: 'Alertes' },
] as const

export function HistoryCard({ machineId }: { machineId: string }) {
  const [days, setDays] = useState(7)
  const [only, setOnly] = useState<'all' | 'alerts'>('alerts')
  const { history, error } = useHistory(days)
  const all = history[machineId] ?? []
  const events = only === 'alerts' ? all.filter((e) => e.severity !== 'ok') : all

  return (
    <Card
      anchor="history"
      title={`Historique · ${all.length} événement${mark(all.length)}`}
      flush
      action={(
        <div className="history-filters">
          <div className="segmented" role="group" aria-label="Type d’événements">
            {severities.map((s) => (
              <button key={s.value} type="button" className={only === s.value ? 'is-active' : ''} aria-pressed={only === s.value} onClick={() => setOnly(s.value)}>{s.label}</button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Période">
            {ranges.map((r) => (
              <button key={r.days} type="button" className={days === r.days ? 'is-active' : ''} aria-pressed={days === r.days} onClick={() => setDays(r.days)}>{r.label}</button>
            ))}
          </div>
        </div>
      )}
    >
      {error && <p className="empty muted">{error}</p>}
      <EventList
        events={events.slice(0, 150)}
        empty={isLive ? 'Rien sur cette période.' : 'Aucun événement.'}
      />
      {events.length > 150 && <p className="empty muted small">150 plus récents affichés sur {events.length}.</p>}
    </Card>
  )
}
