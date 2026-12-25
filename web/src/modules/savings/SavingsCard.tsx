import { mark } from '../../core/format'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useSavings } from '../../core/api'
import { goTo } from '../../core/goto'
import type { SavedApp, SavingsDay } from '../../core/types'
import { useBlock } from '../overview/blockContext'
import { closedText, countText, isEmpty, totalText } from './text'

const dayName = (day: string, weekday: 'short' | 'long') =>
  new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday }).replace('.', '')

/** Une case par appli ou onglet évité : on peut les compter à l'œil. */
function Week({ days }: { days: SavingsDay[] }) {
  const label = days.map((d) => `${dayName(d.day, 'long')} : ${countText(d.apps, d.tabs) || 'rien'}`).join(', ')
  return (
    <div className="saved-week" role="img" aria-label={`Évités jour par jour : ${label}`}>
      {days.map((d, i) => (
        <div key={d.day} className={i === days.length - 1 ? 'is-today' : ''} title={`${dayName(d.day, 'long')} : ${countText(d.apps, d.tabs) || 'rien'}`}>
          <span className="saved-cells">
            {Array.from({ length: d.tabs }, (_, n) => <i key={`t${n}`} className="is-tab" />)}
            {Array.from({ length: d.apps }, (_, n) => <i key={`a${n}`} />)}
          </span>
          <span>{dayName(d.day, 'short')}</span>
        </div>
      ))}
    </div>
  )
}

function List({ title, tab, items }: { title: string; tab?: boolean; items: SavedApp[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3 className="saved-title"><i className={tab ? 'is-tab' : ''} aria-hidden />{title}</h3>
      <ul className="saved-list">
        {items.map((x) => (
          <li key={x.name}>
            <b>{x.name}</b>
            <span className="muted small">{x.days} jour{mark(x.days)}</span>
            <span className="muted small">{x.did.join(' · ')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** « Tu as économisé » : les applis et les onglets que Hune a évité d'ouvrir. full : avec la liste. */
export function SavingsCard({ full = false }: { full?: boolean }) {
  const { data, error } = useSavings()
  const block = useBlock()
  const closed = data ? closedText(data.week) : ''
  const total = data ? totalText(data) : ''
  return (
    <Card title="Tu as économisé" anchor="savings" action={full ? <span className="mono muted">7 derniers jours</span> : <button type="button" className="linkbtn" onClick={() => goTo('care', ['savings'])}>Voir le détail</button>}>
      {!data ? <p className="empty muted">{error ?? 'Chargement…'}</p> : isEmpty(data.week) ? (
        <div className="empty-art">
          <pre aria-hidden>{String.raw` _______
|_|_|_|x|
|       |
'-------'`}</pre>
          <p>{total ? 'Rien ces 7 derniers jours.' : 'Chaque appli et chaque onglet que Hune t’évite d’ouvrir s’affichera ici.'}</p>
          {total && <p className="small">{total}</p>}
        </div>
      ) : (
        <>
          {!full && <p className="muted small">Ces 7 derniers jours :</p>}
          <div className="saved-top">
            <div className="saved-numbers">
              <p><b>{data.week.apps}</b><span><i aria-hidden />ouverture{mark(data.week.apps)} d’appli évitée{mark(data.week.apps)}</span></p>
              <p><b>{data.week.tabs}</b><span><i className="is-tab" aria-hidden />onglet{mark(data.week.tabs)} évité{mark(data.week.tabs)}</span></p>
            </div>
            {block.shows('week') && <Week days={data.days} />}
          </div>
          {closed && block.shows('closed') && <p className="saved-line">Et Hune a fait le ménage pour toi : <b>{closed}</b>.</p>}
          {full && (
            <>
              <div className="saved-lists">
                <List title="Applis" items={data.apps} />
                <List title="Onglets" tab items={data.tabs} />
              </div>
              {total && <p className="saved-line muted small">{total}</p>}
            </>
          )}
        </>
      )}
      {full && (
        <HowTo title="Comment Hune compte">
          <p>Quand tu fais quelque chose dans Hune, comme changer une scène ou vérifier un lien, tu n’as pas à passer par l’appli ou le site habituel : Hune en compte un de moins.</p>
          <p>Seules les actions réussies comptent. Une même appli compte une fois par jour, même si tu t’en sers dix fois.</p>
          <p>Le compte reste sur ton PC, sans le détail de ce que tu as fait.</p>
        </HowTo>
      )}
    </Card>
  )
}
