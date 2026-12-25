// Le son de chaque appli : baisser la musique ou couper une vidéo sans quitter le jeu.
import { useEffect, useRef, useState } from 'react'
import { setSound } from '../../core/api'
import type { PanelSound } from '../../core/types'
import { IconSpeaker } from '../stream/sceneIcons'

export function Mixer({ sound, onDone }: { sound: PanelSound; onDone: () => void }) {
  if (!sound.master) return null
  return (
    <section>
      <h2>Son</h2>
      <ul className="panel-sounds">
        <Row id="" name="Tout le PC" volume={sound.master.volume} muted={sound.master.muted} onDone={onDone} />
        {sound.apps.map((a) => <Row key={a.id} id={a.id} name={a.name} volume={a.volume} muted={a.muted} onDone={onDone} />)}
      </ul>
      {sound.apps.length === 0 && <p className="muted small">Aucune appli n’a de son pour l’instant.</p>}
    </section>
  )
}

const SEND_EVERY = 90 // ms : on entend le changement en tirant, sans noyer Windows
const HOLD = 1300 // ms : le temps que la prochaine lecture confirme, sinon le curseur reviendrait en arrière

function Row({ id, name, volume, muted, onDone }: { id: string; name: string; volume: number; muted: boolean; onDone: () => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const [error, setError] = useState('')
  const sending = useRef<ReturnType<typeof setTimeout>>(undefined)
  const holding = useRef<ReturnType<typeof setTimeout>>(undefined)
  const next = useRef(0)
  useEffect(() => () => clearTimeout(holding.current), []) // un dernier réglage en attente part quand même

  const send = (change: { volume?: number; muted?: boolean }) =>
    setSound({ id, ...change }).then(() => setError(''), (e: Error) => setError(e.message))

  function pull(v: number) {
    next.current = v
    setDraft(v)
    clearTimeout(holding.current)
    holding.current = setTimeout(() => setDraft(null), HOLD)
    sending.current ??= setTimeout(() => {
      sending.current = undefined
      send({ volume: next.current, ...(muted && { muted: false }) }) // monter le son d'une appli coupée, c'est vouloir l'entendre
    }, SEND_EVERY)
  }

  const shown = draft ?? volume
  const off = muted && draft === null
  return (
    <li className={off ? 'is-muted' : ''}>
      <button type="button" className="icon-button" aria-pressed={off} title={off ? 'Remettre le son' : 'Couper le son'} aria-label={`${off ? 'Remettre' : 'Couper'} le son : ${name}`} onClick={() => send({ muted: !muted }).then(onDone)}><IconSpeaker off={off} /></button>
      <span className="sound-name" title={name}>{name}</span>
      <input type="range" min={0} max={100} value={shown} aria-label={`Volume : ${name}`} onChange={(e) => pull(Number(e.target.value))} />
      <span className="mono small muted">{off ? 'coupé' : `${shown} %`}</span>
      {error && <span className="small accent-text-warn" role="alert">{error}</span>}
    </li>
  )
}
