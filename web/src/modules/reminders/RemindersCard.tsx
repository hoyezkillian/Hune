// Tes rappels : ceux à venir, ceux qui attendent une réponse, et un petit formulaire. Bloc de la vue
// d'ensemble, et carte des Réglages (settings) avec la façon de prévenir hors de Hune.
import { useState, type FormEvent } from 'react'
import { IconClose } from '../../components/icons'
import { Card } from '../../components/ui'
import { useNow } from '../../components/useNow'
import { addReminder, isLive, removeReminder, saveNoticeSettings, snoozeReminder, tryReminder, useNoticeSettings, useReminders } from '../../core/api'
import type { NoticeSettings, Reminder } from '../../core/types'
import { useBlock } from '../overview/blockContext'
import { Choice, Row } from '../settings/fields'
import { allowed } from '../notices/popups'
import { dayText, howText, localValue, nextHour, repeatText } from './when'
import './reminders.css'

const repeats: { value: Reminder['repeat']; text: string }[] = [{ value: '', text: 'Une fois' }, { value: 'day', text: 'Tous les jours' }, { value: 'week', text: 'Toutes les semaines' }]

export function RemindersCard({ settings = false }: { settings?: boolean }) {
  const { data, error: readError } = useReminders()
  const block = useBlock()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const now = useNow()
  const run = async (f: () => Promise<unknown>) => {
    setError('')
    try { await f() } catch (e) { setError((e as Error).message) }
  }
  const list = data?.reminders ?? []
  const shown = settings ? list : list.slice(0, block.count(4))
  const empty = !!data && !list.length && !data.rung.length

  return (
    <Card anchor="reminders" title="Rappels" action={data && !empty && !adding && <button type="button" className="linkbtn" onClick={() => setAdding(true)}>Ajouter</button>}>
      {!data ? <p className="empty muted">{readError ?? 'Chargement…'}</p> : (
        <>
          {empty && !adding && (
            <div className="reminder-empty">
              <p>N’oublie plus rien : Hune te prévient à l’heure, même en jeu.</p>
              <p className="muted small">Ou dis à l’Assistant : « rappelle-moi de lancer le live à 20 h ».</p>
              <button type="button" className="button button-sm" onClick={() => setAdding(true)}>Ajouter un rappel</button>
            </div>
          )}
          {!empty && (
            <ul className="reminder-list">
              {data.rung.map((r) => (
                <li key={r.id} className="accent-warn">
                  <span><b>{r.text}</b><span className="muted small">C’était {dayText(new Date(r.at), now)}</span></span>
                  <span className="row-buttons">
                    <button type="button" className="button button-sm" onClick={() => void run(() => snoozeReminder(r.id, 10))}>Dans 10 min</button>
                    <button type="button" className="button button-sm" onClick={() => void run(() => removeReminder(r.id))}>C’est fait</button>
                  </span>
                </li>
              ))}
              {shown.map((r) => (
                <li key={r.id}>
                  <span><b>{r.text}</b><span className="muted small">{[dayText(new Date(r.at), now), repeatText(r.repeat, new Date(r.at))].filter(Boolean).join(' · ')}</span></span>
                  <button type="button" className="icon-button" aria-label={`Supprimer le rappel « ${r.text} »`} title="Supprimer" onClick={() => void run(() => removeReminder(r.id))}><IconClose /></button>
                </li>
              ))}
            </ul>
          )}
          {shown.length < list.length && <p className="muted small">Et {list.length - shown.length} de plus dans les Réglages.</p>}
          {adding && <NewReminder onDone={() => setAdding(false)} />}
          {error && <p className="accent-text-warn small" role="alert">{error}</p>}
        </>
      )}
      {settings && <OutsideHune />}
    </Card>
  )
}

function NewReminder({ onDone }: { onDone: () => void }) {
  const outside = useNoticeSettings().data
  const [text, setText] = useState('')
  const [at, setAt] = useState(() => localValue(nextHour(new Date())))
  const [repeat, setRepeat] = useState<Reminder['repeat']>('')
  const [error, setError] = useState('')
  async function add(e: FormEvent) {
    e.preventDefault()
    const date = new Date(at)
    if (!(date.getTime() > Date.now())) return setError('Cette heure est déjà passée.')
    try {
      await addReminder(text.trim(), date, repeat)
      onDone()
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <form className="reminder-form" onSubmit={(e) => void add(e)}>
      <input className="input" aria-label="Ce que Hune doit te rappeler" placeholder="Lancer le live" maxLength={200} autoFocus value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      <input className="input" type="datetime-local" aria-label="Quand" required value={at} onChange={(e) => { setAt(e.target.value); setError('') }} />
      <select className="input" aria-label="Répéter" value={repeat} onChange={(e) => setRepeat(e.target.value as Reminder['repeat'])}>
        {repeats.map((r) => <option key={r.value} value={r.value}>{r.text}</option>)}
      </select>
      <div className="row-buttons">
        <button type="submit" className="button button-sm button-primary" disabled={!text.trim() || !at}>Me le rappeler</button>
        <button type="button" className="button button-sm" onClick={onDone}>Annuler</button>
      </div>
      <p className="muted small">{howText(outside?.available ? outside.settings : null, allowed('reminder'))}</p>
      {error && <p className="accent-text-warn small" role="alert">{error}</p>}
    </form>
  )
}

const onOff = [{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]

/** Être prévenu quand Hune n'est pas à l'écran. */
function OutsideHune() {
  const { data, reload } = useNoticeSettings()
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  if (!data) return null
  if (!isLive || !data.available) return <p className="muted small">Les notifications Windows, même en jeu, se règlent dans l’application Hune, sur un PC Windows.</p>
  const s = data.settings
  const run = async (f: () => Promise<unknown>, text = '') => {
    try {
      await f()
      setMessage(text ? { text, ok: true } : null)
    } catch (e) {
      setMessage({ text: (e as Error).message, ok: false })
    }
    reload()
  }
  const change = (patch: Partial<NoticeSettings>) => void run(() => saveNoticeSettings(patch))
  return (
    <>
      <ul className="settings-list reminder-ways">
        <Row label="Notification Windows" hint="Même si la page de Hune est fermée. Hune doit tourner, au moins près de l’horloge.">
          <Choice label="Notification Windows" value={s.windows} options={onOff} onChange={(windows) => change({ windows })} />
        </Row>
        <Row label="Par-dessus un jeu" hint="Windows cache ses notifications pendant un jeu : Hune affiche la sienne 12 secondes, en bas à droite. Tes spectateurs ne la voient pas.">
          <Choice label="Par-dessus un jeu" value={s.game} options={onOff} onChange={(game) => change({ game })} />
        </Row>
        <Row label="Son" hint="Le son de rappel de Windows. En live, tes spectateurs peuvent l’entendre.">
          <Choice label="Son des rappels" value={s.sound} options={onOff} onChange={(sound) => change({ sound })} />
        </Row>
      </ul>
      <div className="row-buttons">
        <button type="button" className="button button-sm" onClick={() => void run(() => tryReminder(false), 'Regarde en bas à droite. Rien ? Dans Windows, vérifie que « Ne pas déranger » est coupé.')}>Essayer sous Windows</button>
        <button type="button" className="button button-sm" onClick={() => void run(() => tryReminder(true), 'Voilà la carte que tu verras en jeu. Si un jeu la cache, mets-le en « fenêtré sans bordure ».')}>Essayer celle des jeux</button>
      </div>
      {message && <p className={`small ${message.ok ? 'muted' : 'accent-text-warn'}`} role="status">{message.text}</p>}
    </>
  )
}
