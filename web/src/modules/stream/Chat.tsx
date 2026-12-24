// Le chat Twitch : la liste des messages (partagée avec la mini-fenêtre) et sa carte dans HUNE Studio.
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Card } from '../../components/ui'
import type { ChatBadge, ChatMessage } from '../../core/types'
import { setMini, useMini, watchChat } from './mini'
import { useChat } from './useChat'

const badges: Record<ChatBadge, string> = { broadcaster: 'streamer', moderator: 'modo', vip: 'VIP', subscriber: 'abonné' }
const emote = (id: string, size: '1.0' | '2.0') => `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/default/dark/${size}`

function Line({ m }: { m: ChatMessage }) {
  const name = <b className="chat-name" style={m.color ? ({ '--who': m.color } as CSSProperties) : undefined}>{m.name}</b>
  const text = m.parts.map((p, i) => (p.emote
    ? <img key={i} className="chat-emote" src={emote(p.emote, '1.0')} srcSet={`${emote(p.emote, '2.0')} 2x`} alt={p.text} title={p.text} referrerPolicy="no-referrer" />
    : <span key={i}>{p.text}</span>))
  return (
    <li className={m.notice ? 'is-notice' : undefined} title={new Date(m.time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}>
      {m.badges.map((b) => <span key={b} className="chat-badge">{badges[b]}</span>)}
      {name}
      {m.notice && <span> {m.notice}</span>}
      {m.bits > 0 && <span className="chat-badge">{m.bits} bits</span>}
      {text.length > 0 && <>{m.action ? ' ' : <span className="chat-colon"> : </span>}<span className={m.action ? 'chat-action' : undefined}>{text}</span></>}
    </li>
  )
}

/** Suit les nouveaux messages, sauf si on est remonté lire les anciens. */
export function ChatLog() {
  const { chat, error } = useChat()
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const follow = useRef(true)
  const [away, setAway] = useState(false)
  const messages = chat?.messages ?? []

  const toEnd = () => { if (follow.current && box.current) box.current.scrollTop = box.current.scrollHeight }
  useLayoutEffect(toEnd, [chat])
  // Une emote qui finit de charger ou une fenêtre agrandie change la hauteur : rester en bas.
  useLayoutEffect(() => {
    const sizes = new ResizeObserver(toEnd)
    if (box.current) sizes.observe(box.current)
    if (list.current) sizes.observe(list.current)
    return () => sizes.disconnect()
  }, [])

  function onScroll() {
    const el = box.current
    if (!el) return
    follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    setAway(!follow.current)
  }

  const waiting = error || (!chat ? 'Chargement…'
    : !chat.channel ? 'Branche ta chaîne Twitch dans HUNE Studio pour voir son chat.'
      : !chat.connected ? 'Connexion au chat…'
        : messages.length === 0 ? 'Personne n’a encore écrit. Les messages arriveront ici.' : '')
  return (
    <div className="chat">
      {waiting && <p className="chat-wait muted small" role="status">{waiting}</p>}
      <div ref={box} className="chat-scroll" role="log" aria-label="Messages du chat" aria-live="off" tabIndex={0} onScroll={onScroll}>
        <ul ref={list}>{messages.map((m) => <Line key={m.id} m={m} />)}</ul>
      </div>
      {away && <button type="button" className="button button-sm chat-latest" onClick={() => { follow.current = true; toEnd() }}>Revenir au direct ↓</button>}
    </div>
  )
}

export function ChatCard() {
  const { chat: mini } = useMini()
  return (
    <Card anchor="chat" title="Chat" className="mt" action={
      <button type="button" className="button button-sm" aria-pressed={mini} onClick={() => setMini({ chat: !mini })}>{mini ? 'Ne plus garder en petit' : 'Garder en petit'}</button>
    }>
      {mini && <p className="muted small mini-hint">Change de page : ton chat te suit en petit, sous ton live s’il est affiché.</p>}
      <div className="chat-card" ref={watchChat}><ChatLog /></div>
    </Card>
  )
}
