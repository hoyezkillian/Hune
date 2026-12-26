// Une photo derrière soi, à la webcam (agent : live/behind.go).
// OBS retire le vrai fond : tout seul s'il a ce qu'il faut, sinon avec un fond vert.
import { useState } from 'react'
import { HowTo } from '../../components/Help'
import { useAction } from '../../components/useAction'
import type { ObsBehind, ObsCut, ObsItem, ObsItemChange } from '../../core/types'
import { Slider } from './LookControls'
import { pickFile, wholePicture } from './pictures'

const names: Record<ObsCut, string> = { nvidia: 'Tout seul (carte NVIDIA)', ai: 'Tout seul (module d’OBS)', green: 'J’ai un fond vert', none: 'Il est déjà retiré' }
const help: Record<ObsCut, string> = {
  nvidia: 'Ta carte graphique te détoure, sans fond vert.',
  ai: 'Le module gratuit d’OBS te détoure, sans fond vert.',
  green: 'Il faut un vrai tissu ou mur, vert ou bleu, bien éclairé derrière toi.',
  none: 'Pour une caméra qui arrive déjà sans fond, par exemple avec un autre filtre d’OBS.',
}

export function BehindForm({ item, cuts, busy, change }: { item: ObsItem; cuts: ObsCut[]; busy: boolean; change: (c: ObsItemChange) => Promise<boolean> }) {
  const now = item.behind
  const alone = cuts.find((c) => c === 'nvidia' || c === 'ai')
  const [picked, setPicked] = useState<ObsBehind | null>(alone ? { method: alone, color: 'green', tolerance: 40 } : null)
  const photo = useAction()
  const way = now ?? picked
  const set = (part: Partial<ObsBehind>) => {
    const next = { color: 'green' as const, tolerance: 40, ...way, method: way?.method ?? 'green', ...part }
    if (now) void change({ behind: next })
    else setPicked(next)
  }
  const choose = (file: File | undefined) => {
    if (!file || !way) return
    photo.run(async () => {
      const { image } = await wholePicture(file, 1920, 8 << 20)
      await change({ behind: { ...way, image: image.slice(image.indexOf(',') + 1) } })
    })
  }
  const wait = busy || photo.busy
  return (
    <div className="behind-form">
      <p className="stat-label">Photo derrière toi</p>
      <p className="muted small">Ton vrai fond disparaît, ta photo le remplace. Comment le retirer ?</p>
      <div className="chip-row">
        {[...cuts, 'none' as const].map((c) => <button key={c} type="button" className={`button button-sm${way?.method === c ? ' is-on' : ''}`} aria-pressed={way?.method === c} disabled={wait} onClick={() => set({ method: c })}>{names[c]}</button>)}
      </div>
      {way && <p className="muted small">{help[way.method]}</p>}
      {way?.method === 'green' && (
        <>
          <div className="chip-row">
            {([['green', 'Vert'], ['blue', 'Bleu']] as const).map(([c, label]) => <button key={c} type="button" className={`button button-sm${way.color === c ? ' is-on' : ''}`} aria-pressed={way.color === c} disabled={wait} onClick={() => set({ color: c })}>{label}</button>)}
          </div>
          {now && <Slider label="Force" value={way.tolerance} min={5} max={100} step={1} show={(v) => `${v} %`} onSet={(tolerance) => set({ tolerance })} />}
          {now && <p className="muted small">Le tissu se voit encore ? Monte la force. Tu deviens transparent ? Baisse-la.</p>}
        </>
      )}
      {!alone && (
        <HowTo title="Je n’ai pas de fond vert">
          <p>OBS peut te détourer tout seul, avec un ajout gratuit à installer une fois. Hune ne l’installe pas à ta place.</p>
          <ol>
            <li>Avec une carte NVIDIA RTX, installe <a href="https://www.nvidia.com/en-us/geforce/broadcasting/broadcast-sdk/resources/" target="_blank" rel="noreferrer">NVIDIA Video Effects</a>, le fichier fait pour ta carte.</li>
            <li>Sur un autre PC, installe le module <a href="https://github.com/royshil/obs-backgroundremoval/releases/latest" target="_blank" rel="noreferrer">Background Removal</a>. Il fait travailler ton PC pendant le live.</li>
            <li>Ferme OBS et relance-le : un bouton « Tout seul » apparaît ici.</li>
          </ol>
        </HowTo>
      )}
      <div className="chip-row">
        <label className={`button button-sm file-button${wait || !way ? ' is-disabled' : ''}`}>{photo.busy ? 'Un instant…' : now ? 'Changer de photo' : 'Choisir une photo'}
          <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" disabled={wait || !way} onChange={(e) => choose(pickFile(e))} />
        </label>
        {now && <button type="button" className="button button-sm" disabled={wait} onClick={() => void change({ behind: { ...now, off: true } })}>Remettre mon vrai fond</button>}
      </div>
      {!way && <p className="muted small">Choisis d’abord comment retirer ton fond.</p>}
      {photo.msg && !photo.msg.ok && <p className="accent-text-warn small">{photo.msg.text}</p>}
    </div>
  )
}
