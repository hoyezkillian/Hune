// Parler à Hune en plein jeu : ce qu'il entend, ce qu'il a compris et sa réponse, dans le panneau.
// La souris est au jeu : on répond « oui » ou « non » à la voix.
import { useEffect } from 'react'
import { Markdown } from '../../components/Markdown'
import { useShortcuts } from '../../core/api'
import type { VoiceState } from '../../core/types'
import { cancel, consent, draft, isBusy, now, perform, useConversation, type Item } from '../assistant/conversation'
import { Reader } from '../assistant/Reader'
import type { PanelState } from '../panel/host'
import { AskConfirm } from '../search/AskPanel'
import { showKeys } from '../stream/keys'
import { hear } from './hear'
import { Meter, Words } from './MicButton'
import './voice.css'
import { PANEL, useHeard } from './voice'

const waits = (i: Item) => i.kind === 'consent' || (i.kind === 'ask' && i.state === 'ready')
/** Le temps de lire, avant de rendre l'écran au jeu */
const ANSWER_MS = 25_000
const readingTime = (items: Item[]) => Math.min(60_000, 5_000 + 45 * items.reduce((n, i) => n + (i.kind === 'say' ? i.text.length : i.kind === 'ask' ? [...(i.outcome?.lines ?? []), i.outcome?.text ?? ''].join('').length : 0), 0))

/** Personne n'a répondu : c'est non. Un « oui » plus tard ne doit rien réveiller. */
function giveUp() {
  for (const i of now().items) {
    if (i.kind === 'consent') consent(i.id, false)
    else if (i.kind === 'ask' && i.state === 'ready') cancel(i.id)
  }
}

export function PanelVoice({ state, onEnd }: { state: Exclude<PanelState, 'closed'>; onEnd: () => void }) {
  const voice = useHeard(PANEL, (text) => void hear(text))
  const talk = useConversation()
  const mine = voice?.target === PANEL
  const active = mine && (voice.phase !== 'idle' || voice.ready)
  const items = talk.items.slice(Math.max(0, talk.items.findLastIndex((i) => i.kind === 'me')))
  const waiting = items.some(waits)
  const busy = isBusy(talk)
  const error = mine && voice.phase === 'idle' ? voice.error : ''

  // Ouvert par une phrase, le panneau se referme seul une fois la réponse lue.
  const seen = items.at(-1)
  const heard = voice?.id
  useEffect(() => {
    if (state === 'open' || active || busy) return
    const end = setTimeout(() => { giveUp(); if (state === 'voice') onEnd() }, waiting ? ANSWER_MS : readingTime(seen ? [seen] : []))
    return () => clearTimeout(end)
  }, [state, active, busy, waiting, seen, heard, error, onEnd])

  if (state !== 'voice' && !active && !items.length && !error) return null
  return (
    <section className="panel-voice" data-voice-answers aria-live="polite">
      {active && <Status voice={voice} />}
      {!(active && !waiting) && items.map((i) => <Said key={i.id} item={i} />)}
      {(talk.reading !== null || talk.thinking) && <p className="muted">{talk.thinking ? 'L’IA réfléchit…' : 'Je regarde…'}</p>}
      {waiting && !active && !busy && <Answer />}
      {error && <p className="accent-text-warn" role="alert">{error}</p>}
      {talk.reading !== null && <Reader key={talk.items.length} text={talk.reading} />}
    </section>
  )
}

const Status = ({ voice }: { voice: VoiceState }) => (
  <p className="panel-hearing"><Meter level={voice.level} still={voice.phase !== 'listening'} />{voice.partial ? <span><Words text={voice.partial} /></span> : <b>{voice.phase === 'listening' ? 'Je t’écoute…' : 'J’écris ta phrase…'}</b>}</p>
)

function Answer() {
  const keys = useShortcuts().data?.actions.find((a) => a.id === 'voice:toggle')?.keys
  if (!keys) return <p className="muted small">Rallume le micro, puis dis « oui » ou « non ».</p>
  return <p className="muted small">Appuie sur {showKeys(keys).join(' + ')}, puis dis « oui » ou « non ».</p>
}

function Said({ item }: { item: Item }) {
  switch (item.kind) {
    case 'me': return <p className="panel-me">« {item.text} »</p>
    case 'consent': return (
      <div className="panel-ask">
        <h3>Je demande à l’IA ?</h3>
        <p>Ta question part chez {item.to}, en texte, avec la liste de ce que Hune sait faire. Rien d’autre.</p>
        <div className="row-buttons">
          <button type="button" className="button button-sm" data-answer="no" onClick={() => consent(item.id, false)}>Non merci</button>
          <button type="button" className="button button-primary button-sm" data-answer="yes" onClick={() => consent(item.id, true)}>Envoyer</button>
        </div>
      </div>
    )
    case 'ask': return (
      <div className="panel-ask ask-panel">
        <h3>{item.ask.title}</h3>
        {item.state === 'cancelled' ? <p className="muted">Annulé. Rien n’a bougé.</p>
          : item.outcome ? <>{item.outcome.lines.map((l) => <p key={l} className={item.outcome?.ok ? '' : 'accent-text-warn'}>{l}</p>)}{item.outcome.text && <Markdown text={item.outcome.text} />}</>
            : item.ask.confirm ? <AskConfirm ask={item.ask} busy={item.state === 'busy'} onDraft={(j) => draft(item.id, j)} onCancel={() => cancel(item.id)} onAccept={(j) => void perform(item.id, j)} />
              : <p className="muted">Un instant…</p>}
      </div>
    )
    default: return (
      <div className={item.failed ? 'accent-text-warn' : ''}>
        {item.ai ? <><Markdown text={item.text} /><p className="muted small">Réponse de l’IA. Elle peut se tromper.</p></> : <p>{item.text}</p>}
        {item.entries.length > 0 && item.text.endsWith(':') && (
          <>
            <ul className="panel-places">{item.entries.map((e) => <li key={e.id}>{e.title}</li>)}</ul>
            <p className="muted small">Pour choisir, ouvre la page Assistant de Hune.</p>
          </>
        )}
      </div>
    )
  }
}
