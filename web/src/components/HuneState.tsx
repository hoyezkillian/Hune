import { useEffect, useState } from 'react'
import { applyUpdate, checkUpdateNow, isLive, isTrial, onUpdateChecked, useUpdate } from '../core/api'
import type { UpdateInfo } from '../core/types'
import { IconDownload } from './icons'

// Dans la barre du haut : l'état de Hune et sa version (à vérifier d'un clic), et le bouton
// « Mettre à jour » quand une release plus récente existe sur GitHub. L'agent télécharge alors
// le nouveau .exe, le met à la place de l'ancien et redémarre.
export function HuneState() {
  const { data: polled } = useUpdate()
  const [checked, setChecked] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const data = checked ?? polled
  useEffect(() => onUpdateChecked(setChecked), [])

  async function verify() {
    setChecking(true)
    try {
      await checkUpdateNow()
    } catch {
      /* l'agent ne répond pas : on garde l'affichage actuel */
    } finally {
      setChecking(false)
    }
  }

  async function update(from: string) {
    setState({ busy: true, error: '' })
    try {
      await applyUpdate(from)
    } catch (e) {
      setState({ busy: false, error: (e as Error).message })
    }
  }

  // Site de démo : pas d'agent, on affiche la dernière version publiée au moment du build.
  const version = isLive ? data?.current : __APP_VERSION__
  const status = !isLive || !data || data.available ? '' : !data.supported ? (isTrial ? '' : 'développement') : checking ? 'vérification…' : data.error ? 'vérification impossible' : 'à jour'
  return (
    <>
      {isLive && data?.available && (
        <div className="top-update">
          <button type="button" className="button button-primary button-sm" onClick={() => update(data.current)} disabled={state.busy}>
            <IconDownload />
            <span>{state.busy ? 'Installation…' : `Mettre à jour (${data.latest})`}</span>
          </button>
          <div role="status">
            {(state.busy || state.error) && <p>{state.busy ? 'Téléchargement puis redémarrage : la page se recharge toute seule.' : state.error}</p>}
          </div>
        </div>
      )}
      <div className="top-state" title={(isLive && data?.error) || undefined}>
        <span className={`status-dot ${isLive ? '' : 'is-demo'}`} aria-hidden />
        <p>
          <span>{isLive ? 'Hune veille sur ce PC' : 'Démo · données fictives'}</span>
          {version && (
            <span className="top-version">
              {version}{status && <> · {status}</>}
              {isLive && data?.supported && !data.available && (
                <button type="button" className="top-check" onClick={verify} disabled={checking} title="Vérifier s’il existe une nouvelle version" aria-label="Vérifier les mises à jour">↻</button>
              )}
            </span>
          )}
        </p>
      </div>
    </>
  )
}
