import { useState } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, refreshDeals, useDeals } from '../../core/api'
import { dealEnd, euros } from './tonight'

const SHOWN = 4

/** Les jeux de la liste de souhaits Steam qui sont en promo. */
export function DealsCard() {
  const { data, error, reload } = useDeals()
  const [all, setAll] = useState(false)
  const [now] = useState(() => new Date())
  const { busy, msg, run } = useAction(reload)
  const items = data?.items ?? []
  const again = isLive && <button type="button" className="button button-sm" disabled={busy} onClick={() => run(refreshDeals)}>{busy ? 'Vérification…' : 'Vérifier maintenant'}</button>

  return (
    <Card anchor="deals" title="Tes envies en promo" action={data?.state === 'ok' && <span className="muted small">{items.length} sur {data.wishlist} dans ta liste de souhaits</span>}>
      {!data ? <p className="empty muted">{error ?? 'Chargement…'}</p>
        : data.state === 'loading' ? <p className="empty muted">Je regarde ta liste de souhaits Steam…</p>
        : data.state === 'no_account' ? <p className="empty muted">Installe Steam et connecte-toi : les promos de ta liste de souhaits s’afficheront ici.</p>
        : data.state === 'empty' ? (
          <div className="deals-help">
            <p>Je ne vois aucun jeu dans ta liste de souhaits Steam.</p>
            <p className="muted small">Si elle n’est pas vide, c’est que ton profil la cache. Sur Steam, ouvre la page de confidentialité et mets « Détails des jeux » sur « Public ».</p>
            <div className="row-buttons">
              <a className="button button-sm" href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer">Ouvrir la page Steam</a>
              {again}
            </div>
          </div>
        ) : (
          <>
            {data.state === 'error' && <p className="accent-text-warn small">Steam ne répond pas pour l’instant{items.length > 0 ? ' : voici les dernières promos vues.' : '. Réessaie dans un moment.'}</p>}
            {items.length > 0 ? (
              <ul className="deals">
                {(all ? items : items.slice(0, SHOWN)).map((d) => (
                  <li key={d.appId}>
                    <a href={`https://store.steampowered.com/app/${d.appId}/`} target="_blank" rel="noopener noreferrer">
                      <img src={d.headerUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                      <span className="deal-text"><b>{d.name}</b><span className="muted small">{dealEnd(d.endsAt, now)}</span></span>
                      <span className="deal-price"><span className="tag">−{d.percent} %</span><b>{euros(d.finalCents)}</b><s className="muted small">{euros(d.originalCents)}</s></span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : data.state === 'ok' && <p className="empty muted">Rien en promo en ce moment. Je revérifie toutes les 3 heures.</p>}
            <div className="row-buttons">
              {items.length > SHOWN && <button type="button" className="linklike small" onClick={() => setAll((x) => !x)}>{all ? 'Réduire' : `Voir les ${items.length} promos`}</button>}
              {data.state === 'error' && again}
            </div>
          </>
        )}
      {msg && !msg.ok && <p className="accent-text-warn small" role="status">{msg.text}</p>}
    </Card>
  )
}
