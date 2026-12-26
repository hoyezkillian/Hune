// L'assistant : la barre de demande (Ctrl+K) en discussion. Hune agit seul quand il comprend, répond avec
// ce qu'il sait du PC, et passe la main à l'IA réglée dans HUNE Gaming pour le reste.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { IconPlus, IconSend } from '../../components/icons'
import { Markdown } from '../../components/Markdown'
import { useGaming } from '../../core/api'
import { goTo } from '../../core/goto'
import { recipient } from '../gaming/aiPrivacy'
import { AskConfirm } from '../search/AskPanel'
import { fromPicks, icons, useAbilities, useCommandActions, type Entry } from '../search/useAbilities'
import { showGuide } from '../setup/guide'
import { setVideoLink } from '../tools/link'
import { hear } from '../voice/hear'
import { Hearing, MicButton, MicError, MicSetup } from '../voice/MicButton'
import { thisPage, useHeard } from '../voice/voice'
import './assistant.css'
import { cancel, consent, consult, follow, draft as keepDraft, isBusy, perform, propose, say, startOver, tell, useConversation, type Item } from './conversation'
import { Lookout, type Mood } from './Lookout'
import { Reader } from './Reader'
import { onTry } from './try'

const examples = ['Prépare mon live avec mes scènes favorites', 'Il me reste combien de place ?', 'Mets un fond bleu et violet', 'Range tout', 'Rappelle-moi de lancer le live à 20 h', 'Mon PC va bien ?', 'C’est quoi, les FPS ?']

function greeting() {
  const hour = new Date().getHours()
  return hour < 5 || hour >= 18 ? 'Bonsoir, on fait quoi ?' : 'Bonjour, on fait quoi ?'
}

export function AssistantPage() {
  const talk = useConversation()
  const [hello] = useState(greeting)
  const [draft, setDraft] = useState('')
  const page = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const settings = useGaming(0).data?.settings
  const busy = isBusy(talk)
  const started = talk.items.length > 0
  const [setup, setSetup] = useState(false)
  const voice = useHeard(thisPage, (text) => void hear(text))
  const mine = voice?.target === thisPage
  const hearing = mine && (voice.phase === 'listening' || voice.phase === 'writing')
  const mood: Mood = busy || (hearing && voice.phase === 'writing') ? 'think' : talk.mood ?? (draft.trim() || hearing ? 'listen' : 'idle')

  // La page remplit l'écran sous ce qui la précède (barre du haut, menu du téléphone).
  useLayoutEffect(() => {
    const el = page.current
    if (!el) return
    const measure = () => el.style.setProperty('--above', `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // On suit la discussion. Une carte plus haute que l'écran se montre par le début, pas par ses boutons.
  useEffect(() => {
    const last = end.current?.previousElementSibling
    const tall = !!last && last.clientHeight > (last.parentElement?.clientHeight ?? 0)
    if (tall) last.scrollIntoView({ block: 'start' })
    else end.current?.scrollIntoView({ block: 'end' })
  }, [talk.items, busy])

  // Le champ grandit avec le texte.
  useLayoutEffect(() => {
    const el = field.current
    if (!el || hearing) return // caché pendant l'écoute, il mesurerait zéro
    const measure = () => {
      el.style.height = 'auto'
      if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [draft, hearing])

  // Une phrase à relire avant de l'envoyer (visite de l'Assistant)
  useEffect(() => onTry((phrase) => {
    setDraft(phrase)
    field.current?.focus({ preventScroll: true })
  }), [])

  function submit(text = draft) {
    if (busy || !text.trim()) return
    tell(text)
    setDraft('')
    field.current?.focus({ preventScroll: true })
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.repeat) return
    e.preventDefault()
    submit()
  }

  const to = settings && recipient(settings.aiKind, settings.aiBaseUrl)
  return (
    <div ref={page} className={`assistant ${started ? 'is-talking' : ''}`}>
      {started && (
        <button type="button" className="button button-sm assistant-new" onClick={() => { startOver(); field.current?.focus() }}><IconPlus />Nouvelle discussion</button>
      )}
      <div className="assistant-top">
        <Lookout mood={mood} small={started} />
        <h1 className={started ? 'sr-only' : ''}>{started ? 'Assistant' : hello}</h1>
      </div>

      {started && (
        <div className="assistant-talk" role="log" data-voice-answers aria-label="Ta discussion avec Hune" tabIndex={0}>
          {talk.items.map((i) => <Line key={i.id} item={i} busy={busy} submit={submit} />)}
          {(talk.reading !== null || talk.thinking) && <p className="assistant-wait">{talk.thinking ? 'L’IA réfléchit' : 'Je regarde'}<i /><i /><i /></p>}
          <div ref={end} />
        </div>
      )}

      <div className="assistant-ask">
        {setup && voice && !voice.on && <MicSetup onClose={() => setSetup(false)} />}
        <div className="assistant-field">
          {hearing && <Hearing voice={voice} />}
          <textarea hidden={hearing} ref={field} rows={1} aria-label="Ta demande" placeholder="Demande-moi quelque chose…" maxLength={1000} autoFocus={matchMedia('(hover: hover)').matches}
            value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} />
          {voice?.available && <MicButton voice={voice} setup={setup} onSetup={() => setSetup((s) => !s)} />}
          <button type="button" className="assistant-send" aria-label="Envoyer" title="Envoyer" disabled={busy || !draft.trim()} onClick={() => submit()}><IconSend /></button>
        </div>
        {mine && voice.phase === 'idle' && voice.error && <MicError text={voice.error} />}
        {!started && !(setup && !voice?.on) && <Examples submit={submit} />}
        {!started && <p className="assistant-note"><button type="button" className="linklike" onClick={() => showGuide({ view: 'assistant' })}>Voir tout ce que je sais faire</button></p>}
        {settings && (
          <p className="assistant-note">
            {!settings.aiReady ? <>Je m’occupe de ton PC. Pour discuter de tout, <button type="button" className="linklike" onClick={() => goTo('settings', ['ai'])}>branche une IA gratuite</button>.</>
              : to ? <>Ce que je ne sais pas faire seul est demandé à {to}, jamais ce qu’il y a sur ton PC.</>
                : 'Ce que je ne sais pas faire seul est demandé à l’IA de ton PC. Rien ne part sur Internet.'}
          </p>
        )}
      </div>
      {talk.reading !== null && <Reader key={talk.items.length} text={talk.reading} />}
    </div>
  )
}

const Examples = ({ submit }: { submit: (text: string) => void }) => (
  <div className="assistant-examples">
    {examples.map((e) => <button key={e} type="button" className="button button-sm" onClick={() => submit(e)}>{e}</button>)}
  </div>
)

function Line({ item, busy, submit }: { item: Item; busy: boolean; submit: (text: string) => void }) {
  switch (item.kind) {
    case 'me': return <p className="assistant-me">{item.text}</p>
    case 'consent': return (
      <div className="assistant-hune assistant-card">
        <h2>Je demande à l’IA ?</h2>
        <p>Je ne sais pas répondre seul. Ta question part chez {item.to}, avec la liste de ce que Hune sait faire. Rien d’autre : ni tes fichiers, ni l’état de ton PC.</p>
        <p className="muted small">Je ne te le redemanderai pas pour tes prochaines questions.</p>
        <div className="row-buttons">
          <button type="button" className="button button-sm" data-answer="no" onClick={() => consent(item.id, false)}>Non merci</button>
          <button type="button" className="button button-primary button-sm" data-answer="yes" onClick={() => consent(item.id, true)}>Envoyer</button>
        </div>
      </div>
    )
    case 'ask': return <AskLine item={item} />
    default: return (
      <div className={`assistant-hune ${item.failed ? 'accent-text-warn' : ''}`}>
        {item.ai ? <><Markdown text={item.text} /><p className="muted small">Réponse de l’IA. Elle peut se tromper.</p></> : <p>{item.text}</p>}
        <Offers entries={item.entries} />
        {item.examples && <Examples submit={submit} />}
        {item.orAi && <OrAi question={item.orAi} busy={busy} />}
      </div>
    )
  }
}

function AskLine({ item }: { item: Extract<Item, { kind: 'ask' }> }) {
  const { ask, state, outcome } = item
  const { job } = ask
  if (state === 'offer') return <div className="assistant-hune"><p>Je m’en occupe avec toi :</p><Offers entries={[{ ...ask, words: '', ask }]} /></div>
  const next = outcome?.next
  return (
    <div className="assistant-hune assistant-card ask-panel" role={state === 'done' ? 'status' : undefined}>
      <h2>{ask.title}</h2>
      {state === 'cancelled' ? <p className="muted">Annulé. Rien n’a bougé.</p>
        : outcome ? <>{outcome.lines.map((l) => <p key={l}>{l}</p>)}{outcome.text && <div className="ask-text"><Markdown text={outcome.text} /></div>}</>
          : ask.confirm && job.kind !== 'show' ? <AskConfirm ask={ask} busy={state === 'busy'} onDraft={(j) => keepDraft(item.id, j)} onCancel={() => cancel(item.id)} onAccept={(j) => void perform(item.id, j)} />
            : <p className="muted">Un instant…</p>}
      {next && <div className="row-buttons"><button type="button" className={`button button-sm ${'job' in next ? '' : 'button-primary'}`} onClick={() => ('job' in next ? follow(item.id, { id: 'ask-next', title: next.label, sub: '', icon: ask.icon, job: next.job }) : goTo(next.route, next.anchors))}>{next.label}</button></div>}
    </div>
  )
}

/** Ce que Hune propose : faire une action, ouvrir le bon endroit ou changer un réglage. */
function Offers({ entries }: { entries: Entry[] }) {
  const actions = useCommandActions()
  if (!entries.length) return null

  async function choose(e: Entry) {
    if (e.ask) {
      const { job } = e.ask
      if (job.kind !== 'show') return propose(e.ask)
      if (job.link) setVideoLink(job.link)
      return goTo(job.route, job.anchors, job.press)
    }
    try {
      await e.run?.()
    } catch (err) {
      return say((err as Error).message)
    }
    if (e.action) actions[e.action]()
    if (e.route) goTo(e.route, e.anchors)
  }

  return (
    <ul className="assistant-offers">
      {entries.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => void choose(e)}>
            <span className="nav-icon">{icons[e.icon]}</span>
            <span className="search-text"><b>{e.title}</b><span>{e.sub}</span></span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function OrAi({ question, busy }: { question: string; busy: boolean }) {
  const { ai, entries, context } = useAbilities(question, false)
  return <button type="button" className="linklike small" disabled={busy} onClick={() => consult(question, ai.to, (picks) => fromPicks(picks, entries, context))}>Pas ça ? Demander à l’IA</button>
}
