// Activer le micro : la même chose dans l'Assistant et dans les Réglages.
import { useAction } from '../../components/useAction'
import { installVoice, useVoiceSettings } from '../../core/api'

export function VoiceSetup() {
  const { data, reload } = useVoiceSettings()
  const start = useAction(reload)
  if (!data) return null
  const { state } = data
  if (state.phase === 'installing') return <VoiceProgress progress={state.progress} />
  return (
    <>
      <p>{state.missing ? 'Le micro comprend maintenant bien plus vite. Il lui faut un nouveau téléchargement, une seule fois.' : 'Hune écrit ce que tu dis, puis le fait. Avec un raccourci clavier, ça marche même en plein jeu.'}</p>
      <p className="muted small">Ta voix reste sur ce PC : elle n’est ni envoyée sur Internet, ni gardée. Le micro ne s’allume que quand tu le demandes.</p>
      <div className="row-buttons">
        <button type="button" className="button button-primary" disabled={start.busy} onClick={() => start.run(() => installVoice())}>Activer le micro</button>
        <span className="muted small">Un seul téléchargement, d’environ 690 Mo.</span>
      </div>
      {(state.error || (start.msg && !start.msg.ok)) && <p className="accent-text-warn small" role="alert">{start.msg?.text || state.error}</p>}
    </>
  )
}

const VoiceProgress = ({ progress }: { progress: number }) => (
  <div className="voice-progress" role="status">
    <progress className="editor-progress" value={progress || undefined} aria-label="Installation du micro" />
    <p className="muted small">{progress ? `Téléchargement : ${Math.floor(progress * 100)} %. Tu peux continuer à te servir de Hune.` : 'Je prépare le micro…'}</p>
  </div>
)
