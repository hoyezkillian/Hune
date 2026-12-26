// Personnaliser la vignette : le fond, ce qu'elle montre et où. Le même formulaire dans le panneau,
// où chaque choix se voit tout de suite, et dans HUNE Gaming.
import { useEffect, useRef, useState } from 'react'
import { arrangePanel, isLive, savePanel, useObs } from '../../core/api'
import type { PanelChange, PanelLayout, PanelLook, PanelSettings, PanelStat } from '../../core/types'
import { Choice } from '../settings/fields'
import { LIVE_SCENE, webcams } from './cameras'

const looks: { value: PanelLook; text: string }[] = [{ value: 'dark', text: 'Noir' }, { value: 'light', text: 'Blanc' }, { value: 'hune', text: 'Couleurs de Hune' }]
const stats: { id: PanelStat; label: string }[] = [{ id: 'fps', label: 'FPS' }, { id: 'cpu', label: 'Processeur' }, { id: 'gpu', label: 'Carte graphique' }, { id: 'ram', label: 'Mémoire' }]
const layouts: { id: PanelLayout; label: string }[] = [
  { id: 'left', label: 'À gauche' }, { id: 'right', label: 'À droite' }, { id: 'above', label: 'En haut' }, { id: 'below', label: 'En bas' }, { id: 'split', label: 'À part' },
]

export function LookForm({ settings: s, onSettings }: { settings: PanelSettings; onSettings: () => void }) {
  const [error, setError] = useState('')
  const save = (change: PanelChange) => savePanel(change).then(() => { setError(''); onSettings() }, (e: Error) => setError(e.message))
  const both = s.cam && s.keepChat
  return (
    <div className="look-form">
      <div className="look-line"><b>Fond</b><Choice label="Fond" value={s.look} options={looks} onChange={(look) => save({ look })} /></div>
      <Opacity value={s.opacity} save={(opacity) => save({ opacity })} />
      <fieldset>
        <legend>Mesures</legend>
        <div className="look-checks">
          {stats.map(({ id, label }) => (
            <label key={id} className="check small"><input type="checkbox" checked={s.stats.includes(id)} onChange={() => save({ stats: s.stats.includes(id) ? s.stats.filter((x) => x !== id) : [...s.stats, id] })} />{label}</label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Pour ton live</legend>
        <div className="look-checks">
          <label className="check small"><input type="checkbox" checked={s.keepChat} onChange={() => save({ keepChat: !s.keepChat })} />Chat Twitch</label>
          <label className="check small"><input type="checkbox" checked={s.cam} onChange={() => save({ cam: !s.cam })} />Ma caméra</label>
          {s.cam && <CameraChoice value={s.camName} save={(camName) => save({ camName })} />}
        </div>
      </fieldset>
      {both && (
        <fieldset>
          <legend>Place du chat</legend>
          <div className="look-places">
            {layouts.map((l) => (
              <button key={l.id} type="button" aria-pressed={s.layout === l.id} onClick={() => save({ layout: l.id })}><Plan layout={l.id} />{l.label}</button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="row-buttons">
        {isLive && <button type="button" className="button button-sm" onClick={() => arrangePanel().catch((e: Error) => setError(e.message))}>Placer et agrandir</button>}
        <button type="button" className="button button-sm" onClick={() => save({ reset: true })}>Taille d’origine</button>
      </div>
      {error && <p className="accent-text-warn small" role="alert">{error}</p>}
    </div>
  )
}

/** Le curseur suit la main ; la fenêtre reçoit la valeur au plus dix fois par seconde. */
function Opacity({ value, save }: { value: number; save: (v: number) => Promise<unknown> }) {
  const [draft, setDraft] = useState<number | null>(null)
  const next = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(hold.current), [])
  function pull(v: number) {
    next.current = v
    setDraft(v)
    clearTimeout(hold.current)
    hold.current = setTimeout(() => setDraft(null), 1300)
    timer.current ??= setTimeout(() => { timer.current = undefined; void save(next.current) }, 100)
  }
  return (
    <label className="look-line"><b>Opacité</b><span><input type="range" min={30} max={100} step={5} value={draft ?? value} onChange={(e) => pull(Number(e.target.value))} /><span className="small muted">{draft ?? value} %</span></span></label>
  )
}

function CameraChoice({ value, save }: { value: string; save: (v: string) => void }) {
  const { data: obs } = useObs(5_000)
  const cams = obs?.connected ? webcams(obs) : []
  const known = value === LIVE_SCENE || cams.includes(value)
  return (
    <select className="look-cam" aria-label="Image à montrer" value={known && value !== cams[0] ? value : ''} onChange={(e) => save(e.target.value)}>
      {cams.length === 0 && <option value="">Ma caméra dans OBS</option>}
      {cams.map((c, i) => <option key={c} value={i === 0 ? '' : c}>{c}</option>)}
      <option value={LIVE_SCENE}>Ce que voient tes viewers</option>
    </select>
  )
}

/** Petit plan : la caméra en plein, le chat en lignes */
function Plan({ layout }: { layout: PanelLayout }) {
  const at: Record<PanelLayout, [cam: string, chat: string]> = {
    below: ['2 2 40 15', '2 19 40 9'], above: ['2 13 40 15', '2 2 40 9'], right: ['2 2 23 26', '27 2 15 26'], left: ['19 2 23 26', '2 2 15 26'], split: ['2 2 22 14', '29 14 13 14'],
  }
  const [cam, chat] = at[layout].map((v) => v.split(' ').map(Number))
  const lines = Math.floor((chat[3] - 2) / 4)
  return (
    <svg viewBox="0 0 44 30" width={44} height={30} aria-hidden>
      <rect x={cam[0]} y={cam[1]} width={cam[2]} height={cam[3]} rx={2} fill="currentColor" opacity={0.75} />
      <rect x={chat[0] + 0.5} y={chat[1] + 0.5} width={chat[2] - 1} height={chat[3] - 1} rx={2} fill="none" stroke="currentColor" />
      {Array.from({ length: lines }, (_, i) => <path key={i} d={`M${chat[0] + 3} ${chat[1] + 4 + i * 4}h${chat[2] - (i % 2 ? 9 : 6)}`} stroke="currentColor" />)}
    </svg>
  )
}
