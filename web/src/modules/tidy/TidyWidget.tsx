import { Card } from '../../components/ui'
import { useTidy } from '../../core/api'
import { buildRequest, count, requestSize } from './tidy'
import { TidyReportBox } from './TidyReportBox'
import { useTidyUp } from './useTidyUp'

/** Sur l'accueil : ce que Hune propose de ranger, en un clic. Le détail se choisit sur la page. */
export function TidyWidget() {
  const { data, reload } = useTidy()
  const { busy, done, run } = useTidyUp(reload)
  const request = data && buildRequest(data, {})
  const size = request ? requestSize(request) : { apps: 0, tabs: 0 }
  const what = count(size.apps, size.tabs)
  return (
    <Card title="Tout ranger" action={<a href="#/tidy">Choisir</a>}>
      {!data ? <p className="empty muted">Chargement…</p> : !data.available ? <p className="muted">« Tout ranger » marche sur un PC Windows.</p> : (
        <>
          <div className="tidy-widget">
            <p>{data.live ? 'Tu es en live : Hune ne propose rien à fermer.' : what ? <><b>{what}</b> {size.apps + size.tabs > 1 ? 'traînent' : 'traîne'}. Tu pourras tout rouvrir.</> : 'Rien ne traîne. Ton écran est net.'}</p>
            {what && request && <button type="button" className="button button-primary" disabled={busy} onClick={() => run(request)}>{busy ? 'Rangement…' : 'Tout ranger'}</button>}
          </div>
          <TidyReportBox done={done} />
        </>
      )}
    </Card>
  )
}
