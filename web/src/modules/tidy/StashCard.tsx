import { useState } from 'react'
import { Card } from '../../components/ui'
import { forgetStash, reopenStash } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { TidyStash } from '../../core/types'
import { count, host, reopenSummary, stashTabs } from './tidy'
import { TidyReportBox } from './TidyReportBox'
import type { Done } from './useTidyUp'

/** « Mis de côté » : chaque rangement, à rouvrir en entier ou onglet par onglet. */
export function StashCard({ stashes, reload }: { stashes: TidyStash[]; reload: () => void }) {
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState<Done | null>(null)
  const [asking, setAsking] = useState('')

  async function act(id: string, action: () => Promise<Done | null>) {
    setBusy(id)
    setDone(null)
    setAsking('')
    try {
      setDone(await action())
    } catch (e) {
      setDone({ ok: false, lines: [(e as Error).message] })
    } finally {
      setBusy('')
      reload()
    }
  }

  return (
    <Card title="Mis de côté" anchor="tidy-back" className="mt" flush>
      {done && <div className="pad"><TidyReportBox done={done} /></div>}
      {!stashes.length && <p className="pad muted">Ce que tu ranges t’attend ici, même après un redémarrage.</p>}
      {stashes.map((s, i) => (
        <article key={s.id} className="tidy-stash">
          <header>
            <div>
              <b>{count(s.apps.length, stashTabs(s))}</b>
              <span className="muted small">Rangé {timeAgo(s.at)}{s.openedAt && ` · rouvert ${timeAgo(s.openedAt)}`}</span>
            </div>
            {asking === s.id ? (
              <div className="row-buttons" role="alert">
                <span className="small">Effacer cette liste pour de bon ?</span>
                <button type="button" className="button button-sm button-primary" onClick={() => act(s.id, async () => { await forgetStash(s.id); return null })}>Oui, effacer</button>
                <button type="button" className="button button-sm" onClick={() => setAsking('')}>Annuler</button>
              </div>
            ) : (
              <div className="row-buttons">
                <button type="button" className={`button button-sm ${i === 0 && !s.openedAt ? 'button-primary' : ''}`} disabled={busy !== ''}
                  onClick={() => act(s.id, async () => reopenSummary(await reopenStash(s.id)))}>{busy === s.id ? 'Un instant…' : 'Tout rouvrir'}</button>
                <button type="button" className="button button-sm" disabled={busy !== ''} onClick={() => setAsking(s.id)}>Oublier</button>
              </div>
            )}
          </header>
          <details>
            <summary>Voir la liste</summary>
            <ul>
              {s.apps.map((a) => <li key={a.name}>{a.label}<span className="muted small">appli</span></li>)}
              {s.browsers.flatMap((b, j) => b.windows.flatMap((w, k) => w.map((t, l) => (
                <li key={`${j}-${k}-${l}`}><a href={t.url} target="_blank" rel="noopener noreferrer">{t.title || t.url}</a><span className="muted small">{host(t.url)}</span></li>
              ))))}
            </ul>
          </details>
        </article>
      ))}
    </Card>
  )
}
