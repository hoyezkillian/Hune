// Activer le micro : la même chose dans l'Assistant et dans les Réglages.
import { useState } from 'react'
import { useAction } from '../../components/useAction'
import { installVoice, useVoiceSettings } from '../../core/api'
import type { VoiceModel } from '../../core/types'
import { Choice } from '../settings/fields'

export const modelNames: Record<VoiceModel, string> = { precise: 'Précis', fast: 'Rapide' }
const sizes: Record<VoiceModel, string> = { precise: '466 Mo', fast: '142 Mo' }
const why: Record<VoiceModel, string> = {
  precise: 'Comprend le mieux. Conseillé pour la plupart des PC.',
  fast: 'Répond plus vite sur un PC modeste, mais se trompe un peu plus.',
}

export function VoiceSetup() {
  const { data, reload } = useVoiceSettings()
  const [picked, setPicked] = useState<VoiceModel | null>(null)
  const start = useAction(reload)
  if (!data) return null
  const { state, settings } = data
  const model = picked ?? settings.model
  if (state.phase === 'installing') return <VoiceProgress step={state.step} progress={state.progress} />
  return (
    <>
      <p>Hune écrit ce que tu dis, puis le fait. Avec un raccourci clavier, ça marche même en plein jeu.</p>
      <p className="muted small">Ta voix reste sur ce PC : elle n’est ni envoyée sur Internet, ni gardée. Le micro ne s’allume que quand tu le demandes.</p>
      <div className="voice-model">
        <Choice label="Façon d’écrire" value={model} options={[{ value: 'precise', text: modelNames.precise }, { value: 'fast', text: modelNames.fast }]} onChange={setPicked} />
        <span className="muted small">{why[model]}</span>
      </div>
      <div className="row-buttons">
        <button type="button" className="button button-primary" disabled={start.busy} onClick={() => start.run(() => installVoice(model))}>Activer le micro</button>
        <span className="muted small">Un seul téléchargement, d’environ {sizes[model]}.</span>
      </div>
      {(state.error || (start.msg && !start.msg.ok)) && <p className="accent-text-warn small" role="alert">{start.msg?.text || state.error}</p>}
    </>
  )
}

export const VoiceProgress = ({ step, progress }: { step: string; progress: number }) => (
  <div className="voice-progress" role="status">
    <progress className="editor-progress" value={progress || undefined} aria-label="Installation du micro" />
    <p className="muted small">{step || 'Je prépare le micro…'}</p>
  </div>
)
