// Le petit micro à côté du bouton d'envoi : un clic pour parler, un autre quand on a fini.
import { useState } from 'react'
import { cancelVoice, toggleVoice } from '../../core/api'
import { goTo } from '../../core/goto'
import type { VoiceState } from '../../core/types'
import { IconCross, IconMic } from '../stream/sceneIcons'
import { VoiceSetup } from './VoiceSetup'
import './voice.css'
import { thisPage } from './voice'

/** Ce que Hune entend, à la place du champ. */
export function Hearing({ voice }: { voice: VoiceState }) {
  const writing = voice.phase === 'writing'
  return (
    <div className="hearing" role="status">
      <Meter level={voice.level} still={writing} />
      <span className={voice.partial ? '' : 'muted'}>{voice.partial ? <Words text={voice.partial} /> : writing ? 'J’écris ta phrase…' : 'Je t’écoute…'}</span>
      <button type="button" className="icon-button" title="Oublier" aria-label="Oublier ce que je viens de dire" onClick={() => { cancelVoice().catch(() => {}) }}><IconCross /></button>
    </div>
  )
}

/** Ce qui est déjà écrit : les derniers mots restent visibles quand la phrase est longue. */
export const Words = ({ text }: { text: string }) => <bdi className="voice-words">{text}</bdi>

const shape = [.45, .75, 1, .65, .9, .5]
export const Meter = ({ level, still }: { level: number; still?: boolean }) => (
  <span className={`voice-meter ${still ? 'is-still' : ''}`} aria-hidden>
    {shape.map((s, i) => <i key={i} style={{ transform: `scaleY(${Math.max(.14, Math.min(1, level * s * 1.3))})` }} />)}
  </span>
)

export function MicButton({ voice, setup, onSetup }: { voice: VoiceState; setup: boolean; onSetup: () => void }) {
  const [busy, setBusy] = useState(false)
  const listening = voice.phase === 'listening'
  const label = listening ? 'J’ai fini de parler' : voice.on ? 'Parler' : 'Parler au lieu d’écrire'
  async function press() {
    if (!voice.on) return onSetup()
    setBusy(true)
    await toggleVoice(thisPage).catch(() => {}) // la raison arrive avec l'état
    setBusy(false)
  }
  return (
    <button type="button" className={`assistant-mic ${listening ? 'is-on' : ''}`} data-tour="voice" aria-label={label} title={label}
      aria-pressed={listening} aria-expanded={voice.on ? undefined : setup} disabled={busy || voice.phase === 'writing'} onClick={() => void press()}><IconMic /></button>
  )
}

/** La première fois : ce que ça fait, ce que ça prend, et le bouton pour l'activer. */
export function MicSetup({ onClose }: { onClose: () => void }) {
  return (
    <section className="assistant-card voice-first" aria-label="Activer le micro">
      <button type="button" className="icon-button" title="Fermer" aria-label="Fermer" onClick={onClose}><IconCross /></button>
      <h2>Parle au lieu d’écrire</h2>
      <VoiceSetup />
    </section>
  )
}

export const MicError = ({ text }: { text: string }) => (
  <p className="assistant-note accent-text-warn" role="alert">{text} <button type="button" className="linklike" onClick={() => goTo('settings', ['voice'])}>Réglages du micro</button></p>
)
