// Les petites notifications, posées dans un coin par App.tsx sur toutes les pages.
import { useEffect, useRef, useState } from 'react'
import { IconBell, IconClose } from '../../components/icons'
import { useNow } from '../../components/useNow'
import { isLive, readNotices, removeReminder, snoozeReminder, useReminders, useUpdate } from '../../core/api'
import { goTo } from '../../core/goto'
import { usePrefs } from '../../core/prefs'
import type { Notice, NoticeFeed } from '../../core/types'
import { openNews } from '../news/news'
import { dueText } from '../reminders/when'
import { useGuide } from '../setup/guide'
import { allowed, closePopup, MAX_SHOWN, popup, staysFor, usePopups, type Popup } from './popups'
import './notices.css'

const EVERY = 3_000
const KEY = 'hune-notices-seen' // sessionStorage : recharger la page ne remontre rien

const seen = () => { try { return Number(sessionStorage.getItem(KEY)) || 0 } catch { return 0 } }
const keepSeen = (id: number) => { try { sessionStorage.setItem(KEY, String(id)) } catch { /* vaut pour cette page */ } }

/** Ce que l'agent a à dire : le neuf devient une notification, les rappels restent jusqu'à une réponse. */
function useFeed(on: boolean): [Notice[], () => void] {
  const [pinned, setPinned] = useState<Notice[]>([])
  const [again, setAgain] = useState(0)
  const after = useRef(seen())
  useEffect(() => {
    if (!isLive || !on) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const look = async () => {
      try {
        const feed: NoticeFeed = await readNotices(after.current)
        if (stopped) return
        // Fenêtre restée cachée longtemps : ce qui date n'apprend plus rien.
        for (const n of feed.notices) if (Date.now() - Date.parse(n.at) < 600_000) popup({ id: `n${n.id}`, kind: n.kind, title: n.title, text: n.text, tone: n.tone, ...(n.route && { go: { route: n.route, anchors: n.anchor ? [n.anchor] : [] } }) })
        after.current = feed.last
        keepSeen(feed.last)
        setPinned((old) => (old.map((p) => p.ref).join() === feed.pinned.map((p) => p.ref).join() ? old : feed.pinned))
      } catch { /* Hune redémarre : la barre du haut le dit déjà */ }
      if (!stopped) timer = setTimeout(look, EVERY)
    }
    void look()
    return () => { stopped = true; clearTimeout(timer) }
  }, [on, again])
  return [on ? pinned : [], () => setAgain((n) => n + 1)]
}

const TOLD = 'hune-update-told'
/** Une nouvelle version : dite une seule fois. Le bouton du haut de la page, lui, reste. */
function useNews() {
  const update = useUpdate().data
  const latest = isLive && update?.available ? update.latest : ''
  useEffect(() => {
    try {
      if (!latest || localStorage.getItem(TOLD) === latest) return
      if (popup({ id: 'update', kind: 'news', title: `Hune ${latest.replace(/^v/, '')} est disponible`, text: 'Installe-la quand tu veux, d’un clic en haut de la page.', buttons: [{ label: 'Voir les nouveautés', run: openNews }] })) localStorage.setItem(TOLD, latest)
    } catch { /* stockage coupé : on ne le répète pas à chaque page */ }
  }, [latest])
}

export function Popups({ route }: { route: string }) {
  const prefs = usePrefs()
  const list = usePopups()
  const guide = useGuide()
  const [pinned, reload] = useFeed(prefs.popups || allowed('reminder', prefs))
  useNews()
  const demo = useReminders(0).data?.rung ?? []
  const rung = !allowed('reminder', prefs) ? [] : isLive ? pinned.map((n) => ({ id: n.ref!, text: n.title, at: n.at })) : demo
  const news = list.filter((p) => allowed(p.kind, prefs) && p.go?.route !== route)
  // Celles de la page ouverte ne reviendront pas quand on en sort.
  useEffect(() => { for (const p of list) if (p.go?.route === route) closePopup(p.id) }, [list, route])
  if (guide || !(rung.length + news.length)) return null // la visite guidée garde l'écran pour elle

  const reminders = rung.slice(0, MAX_SHOWN - 1)
  const left = rung.length - reminders.length
  return (
    <section className={`popups is-${prefs.popupPlace} ${route === 'assistant' ? 'is-raised' : ''}`} aria-label="Notifications de Hune">
      {news.slice(-(MAX_SHOWN - reminders.length)).map((p) => <Bubble key={p.id} p={p} />)}
      {reminders.map((r) => <Bell key={r.id} {...r} onAnswer={reload} />)}
      {left > 0 && <button type="button" className="popup popup-more" onClick={() => goTo('settings', ['reminders'])}>{left > 1 ? `${left} autres rappels t’attendent` : 'Un autre rappel t’attend'}</button>}
    </section>
  )
}

function Bubble({ p }: { p: Popup }) {
  const [held, setHeld] = useState(false)
  // Le temps ne passe ni sous la souris, ni quand la fenêtre est cachée.
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const look = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  useEffect(() => {
    if (p.stay || held || hidden) return
    const id = setTimeout(() => closePopup(p.id), staysFor(p))
    return () => clearTimeout(id)
  }, [p, held, hidden])
  const act = (run: () => unknown) => { closePopup(p.id); void run() }
  return (
    <div className={`popup ${p.tone ? `is-${p.tone}` : ''}`} role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div className="popup-text"><b>{p.title}</b>{p.text && <span>{p.text}</span>}</div>
      <button type="button" className="icon-button" aria-label="Fermer" title="Fermer" onClick={() => closePopup(p.id)}><IconClose /></button>
      {(p.buttons || p.go) && (
        <div className="row-buttons">
          {p.buttons?.map((b) => <button key={b.label} type="button" className={`button button-sm ${b.main ? 'button-primary' : ''}`} onClick={() => act(b.run)}>{b.label}</button>)}
          {p.go && <button type="button" className="button button-sm" onClick={() => act(() => goTo(p.go!.route, p.go!.anchors))}>Voir</button>}
        </div>
      )}
    </div>
  )
}

/** Un rappel qui sonne */
function Bell({ id, text, at, onAnswer }: { id: string; text: string; at: string; onAnswer: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const now = useNow()
  async function answer(run: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await run()
      onAnswer()
    } catch (e) {
      setError(e instanceof TypeError ? 'Hune ne répond pas. Est-il toujours ouvert ?' : (e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="popup is-reminder" role="status">
      <span className="popup-icon" aria-hidden><IconBell /></span>
      <div className="popup-text"><span>Rappel · {dueText(new Date(at), now)}</span><b>{text}</b></div>
      <div className="row-buttons">
        <button type="button" className="button button-sm button-primary" disabled={busy} onClick={() => void answer(() => removeReminder(id))}>C’est fait</button>
        <button type="button" className="button button-sm" disabled={busy} onClick={() => void answer(() => snoozeReminder(id, 10))}>Dans 10 min</button>
      </div>
      {error && <p className="accent-text-warn small">{error}</p>}
    </div>
  )
}
