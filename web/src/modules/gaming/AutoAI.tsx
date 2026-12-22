import { useEffect, useState } from 'react'
import { Help } from '../../components/Help'
import { getAIStatus, isLive, pullModel } from '../../core/api'
import type { OllamaStatus } from '../../core/types'

const RECOMMENDED = 'qwen2.5:7b'

/**
 * IA automatique : l'agent cherche Ollama sur ce PC et prend le meilleur modèle installé.
 * Pendant un téléchargement de modèle, on relit l'état toutes les 2 s.
 */
export function AutoAI({ initial }: { initial: OllamaStatus }) {
  const [st, setSt] = useState(initial)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!isLive || !st.pulling) return
    const id = setInterval(() => { getAIStatus().then((s) => setSt(s.ollama)).catch(() => {}) }, 2000)
    return () => clearInterval(id)
  }, [st.pulling])

  async function download() {
    setErr('')
    try {
      await pullModel(RECOMMENDED)
      setSt((s) => ({ ...s, pulling: RECOMMENDED, progress: 0 }))
    } catch (e) {
      setErr((e as Error).message)
    }
  }
  const recheck = () => { getAIStatus().then((s) => setSt(s.ollama)).catch((e) => setErr((e as Error).message)) }

  if (st.pulling) {
    return (
      <div className="auto-ai">
        <p className="small">Téléchargement de <b>{st.pulling}</b>… {st.progress.toFixed(0)} %</p>
        <div className="meter" role="progressbar" aria-valuenow={Math.round(st.progress)} aria-valuemin={0} aria-valuemax={100}><div className="meter-fill fill-ok" style={{ width: `${st.progress}%` }} /></div>
        <p className="muted small">Tu peux continuer à utiliser Hune pendant ce temps.</p>
      </div>
    )
  }
  return (
    <div className="auto-ai">
      {st.running && st.model && <p className="small"><span className="status-dot" aria-hidden />Ton IA est prête, rien à régler. <span className="muted">({st.model})</span></p>}
      {st.running && !st.model && (
        <>
          <p className="small">Dernière étape : télécharge le cerveau de l’IA.</p>
          <button type="button" className="button button-primary button-sm" onClick={download} disabled={!isLive}>Télécharger (4,7 Go)</button>
        </>
      )}
      {!st.running && (
        <>
          <p className="small">Installe <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">Ollama</a> (gratuit), Hune s’occupe du reste. <Help term="localAi" /></p>
          <button type="button" className="button button-sm" onClick={recheck} disabled={!isLive}>C’est installé</button>
        </>
      )}
      {(err || st.error) && <p className="accent-text-warn small">{err || st.error}</p>}
    </div>
  )
}
