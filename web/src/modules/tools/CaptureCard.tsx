import { useState } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { captureScreen, captureZone } from '../../core/api'
import { goTo } from '../../core/goto'

const delays = [{ s: 0, label: 'Tout de suite' }, { s: 3, label: '3 s' }, { s: 5, label: '5 s' }]

export function CaptureCard({ available, onStarted }: { available: boolean; onStarted: () => void }) {
  const [delay, setDelay] = useState(3)
  const { busy, msg, run } = useAction(onStarted)
  return (
    <Card title="Capture d’écran" anchor="capture">
      {!available ? <p className="muted">La capture marche dans Hune ouvert sur ton PC Windows.</p> : (
        <div className="capture">
          <p className="muted">Prends l’écran en photo, puis colle-la où tu veux avec Ctrl+V.</p>
          <div className="row-buttons">
            <button type="button" className="button button-primary" disabled={busy} onClick={() => run(captureZone, 'Dessine la zone à garder. Elle est copiée : tu peux aussi la coller ici avec Ctrl+V.')}>Choisir une zone</button>
            <button type="button" className="button" disabled={busy} onClick={() => run(() => captureScreen(delay), delay ? `Capture dans ${delay} secondes : mets la bonne fenêtre devant.` : 'Capture faite.')}>Tout l’écran</button>
          </div>
          <div className="drop-option">
            <span className="small">Tout l’écran, dans</span>
            <span className="segmented" role="group" aria-label="Délai avant la capture">
              {delays.map((d) => <button key={d.s} type="button" className={delay === d.s ? 'is-active' : ''} aria-pressed={delay === d.s} onClick={() => setDelay(d.s)}>{d.label}</button>)}
            </span>
          </div>
          {msg && <p className={`small${msg.ok ? '' : ' accent-text-warn'}`} role="status">{msg.text}</p>}
          <p className="muted small">En jeu, <button type="button" className="link-button" onClick={() => goTo('stream', ['shortcuts'])}>choisis une touche</button> pour capturer sans quitter ta partie. Certains jeux en plein écran donnent une image noire : passe-les en « fenêtré sans bordure ».</p>
        </div>
      )}
    </Card>
  )
}
