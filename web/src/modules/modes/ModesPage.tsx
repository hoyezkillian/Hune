import { useState } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { PageHero } from '../../components/ui'
import { useModes } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { ModeId } from '../../core/types'
import { modesArt } from './art'
import { ModeReport } from './ModeReport'
import { modeIcon, useModeRunner } from './useModeRunner'
import { ModeEditor } from './ModeEditor'
import { modeInfo } from './modes'

// Repères pour la recherche Ctrl+K (écrits en entier : match.test.ts vérifie qu'ils existent)
const anchor: Record<ModeId, { 'data-anchor': string }> = {
  game: { 'data-anchor': 'mode-game' }, work: { 'data-anchor': 'mode-work' }, evening: { 'data-anchor': 'mode-evening' },
}

export function ModesPage() {
  const { data, error, reload } = useModes()
  const { busy, done, run } = useModeRunner(reload)
  const [editing, setEditing] = useState<ModeId | null>(null)
  const edited = data?.modes.find((m) => m.id === editing)

  return (
    <>
      <AsciiBackdrop art={modesArt} />
      <PageHero path="modes" title="Modes" intro="Un clic, et ton PC est prêt : Hune ouvre les applis qu’il te faut et ferme les autres." />
      <AgentError error={error} />
      {!data && !error && <p className="empty">Chargement…</p>}
      {data && !data.available && <p className="notice">Les modes ouvrent et ferment des applis sur un PC Windows. Cette machine n’en est pas un.</p>}
      {data?.available && (
        <>
          <ModeReport done={done} />
          <div className="mode-grid">
            {data.modes.map((m) => {
              const info = modeInfo[m.id]
              return (
                <section key={m.id} {...anchor[m.id]} className="card mode-card" aria-labelledby={`mode-${m.id}`}>
                  <header>
                    <span className="start-icon">{modeIcon[m.id]}</span>
                    <div>
                      <h2 id={`mode-${m.id}`}>{info.name}</h2>
                      {data.last?.mode === m.id && <span className="muted small">Lancé {timeAgo(data.last.at)}</span>}
                    </div>
                  </header>
                  <p className="muted">{info.hint}</p>
                  {m.configured ? (
                    <dl>
                      {m.open.length > 0 && <div><dt>Ouvre</dt><dd>{m.open.map((i) => i.name).join(', ')}</dd></div>}
                      {m.close.length > 0 && <div><dt>Ferme</dt><dd>{m.close.map((p) => p.label).join(', ')}</dd></div>}
                    </dl>
                  ) : <p>Choisis une fois tes applis, ensuite un clic suffit.</p>}
                  <div className="mode-actions">
                    {m.configured ? (
                      <>
                        <button type="button" className="button button-primary" disabled={busy !== null} onClick={() => run(m)}>{busy === m.id ? 'En cours…' : 'Lancer'}</button>
                        <button type="button" className="button" aria-label={`Modifier le mode ${info.name}`} onClick={() => setEditing(m.id)}>Modifier</button>
                      </>
                    ) : <button type="button" className="button button-primary" onClick={() => setEditing(m.id)}>Choisir mes applis</button>}
                  </div>
                </section>
              )
            })}
          </div>
          <p className="muted small mode-safe">Hune ferme les applis comme si tu cliquais sur la croix. Si un travail n’est pas enregistré, l’appli te le demande d’abord.</p>
          {edited && <ModeEditor key={edited.id} mode={edited} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
        </>
      )}
    </>
  )
}
