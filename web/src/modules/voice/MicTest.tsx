// « Tester mon micro » : Hune montre ce qu'il entend et ce qu'il comprend, sans rien faire de la phrase.
import { useEffect, useRef, useState } from 'react'
import { cancelVoice, isLive, toggleVoice, trialSound } from '../../core/api'
import { dec } from '../../core/format'
import { Meter, Words } from './MicButton'
import { useHeard } from './voice'

/** Ce début de nom dit à Hune que c'est un essai (agent/internal/voice, trial). */
const client = `trial-${Math.random().toString(36).slice(2, 12)}`
const LOW = 0.4

export function MicTest() {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [playing, setPlaying] = useState(false)
  const sound = useRef<HTMLAudioElement | null>(null)
  const voice = useHeard(client, setText)
  const mine = voice?.target === client
  const busy = mine && (voice.phase === 'listening' || voice.phase === 'writing')

  function hush() {
    sound.current?.pause()
    sound.current = null
    setPlaying(false)
  }
  // On quitte la page : ne pas laisser le micro allumé.
  const leaving = useRef(false)
  useEffect(() => { leaving.current = busy })
  useEffect(() => () => {
    sound.current?.pause()
    if (leaving.current) cancelVoice().catch(() => {})
  }, [])

  async function press() {
    hush()
    setProblem('')
    if (!busy) setText('')
    await toggleVoice(client).catch((e: Error) => setProblem(e.message))
  }

  async function listen() {
    if (playing) return hush()
    setProblem('')
    try {
      const url = URL.createObjectURL(await trialSound())
      const audio = new Audio(url)
      sound.current = audio
      audio.onended = () => { URL.revokeObjectURL(url); setPlaying(false) }
      setPlaying(true)
      await audio.play()
    } catch (e) {
      hush()
      setProblem((e as Error).message)
    }
  }

  if (!voice) return null
  const done = mine && !busy && text !== ''
  return (
    <div className="notice voice-test" data-anchor="voice-test">
      <div className="voice-test-top">
        <div>
          <b>Tester ton micro</b>
          <p className="muted small">Dis une phrase. Hune te montre ce qu’il entend, sans rien faire.</p>
        </div>
        <button type="button" className="button button-sm" disabled={voice.phase === 'writing' || (voice.phase === 'listening' && !mine)} onClick={() => void press()}>
          {busy ? 'J’ai fini' : done ? 'Refaire un essai' : 'Tester mon micro'}
        </button>
      </div>
      {busy && <p className="panel-hearing" role="status"><Meter level={voice.level} still={voice.phase === 'writing'} /><span>{voice.partial ? <Words text={voice.partial} /> : 'Je t’écoute…'}</span></p>}
      {done && (
        <div role="status">
          <p className="voice-said">« {text} »</p>
          <p className="small">{voice.peak < LOW ? 'Ta voix est faible. Rapproche-toi du micro, ou monte son volume dans Windows.' : voice.clipped ? 'Ta voix est très forte. Éloigne-toi un peu du micro, ou baisse son volume dans Windows.' : 'Ta voix est bien captée.'}</p>
          <p className="muted small">Phrase écrite {dec(voice.took / 1000)} s après ton dernier mot. Le son s’efface au bout d’une minute.</p>
          {isLive && <button type="button" className="button button-sm" onClick={() => void listen()}>{playing ? 'Arrêter' : 'M’écouter'}</button>}
        </div>
      )}
      {(problem || (mine && !busy && voice.error)) && <p className="accent-text-warn small" role="alert">{problem || voice.error}</p>}
    </div>
  )
}
