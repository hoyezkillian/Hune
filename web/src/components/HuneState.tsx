import { useEffect, useState } from 'react'
import { applyUpdate, checkUpdateNow, isLive, isTrial, onUpdateChecked, useUpdate } from '../core/api'
import type { UpdateInfo } from '../core/types'
import { news, openNews, useNewsSeen } from '../modules/news/news'
import { NewsPanel } from '../modules/news/NewsPanel'
import { IconDownload } from './icons'

// Dans la barre du haut : l'état de Hune et sa version, qui ouvre les nouveautés (un point signale
// une mise à jour, ou des nouveautés pas encore lues), et le bouton « Mettre à jour » quand une
// release plus récente existe sur GitHub. L'agent télécharge alors le nouveau .exe, le met à la
// place de l'ancien et redémarre.
export function HuneState() {
  const { data: polled } = useUpdate()
  const [checked, setChecked] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const seen = useNewsSeen()
  // La plus récente des deux lectures : celle du bouton « Vérifier », puis celles faites toutes les 10 min.
  const [lastPolled, setLastPolled] = useState(polled)
  if (polled !== lastPolled) {
    setLastPolled(polled)
    setChecked(null)
  }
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

  async function update() {
    if (!data) return
    setState({ busy: true, error: '' })
    try {
      await applyUpdate(data.current)
    } catch (e) {
      setState({ busy: false, error: (e as Error).message })
    }
  }

  // Site de démo : pas d'agent, on affiche la dernière version publiée au moment du build.
  const version = isLive ? data?.current : __APP_VERSION__
  const available = isLive && data?.available === true
  const status = !isLive || !data ? '' : available ? '' : !data.supported ? (isTrial ? '' : 'développement') : checking ? 'vérification…' : data.error ? 'vérification impossible' : 'à jour'
  /** La version dont les nouveautés sont à lire : celle à installer, sinon celle qui tourne. */
  const newest = available ? data.latest : data?.supported ? data.current : news[0].version
  const dot = available || (isLive && data !== null && seen !== newest)
  return (
    <>
      {available && (
        <div className="top-update">
          <button type="button" className="button button-primary button-sm" onClick={update} disabled={state.busy} title={`Installer Hune ${data.latest}`}>
            <IconDownload />
            <span>{state.busy ? 'Installation…' : 'Mettre à jour'}</span>
          </button>
          <div role="status">
            {(state.busy || state.error) && <p>{state.busy ? 'Téléchargement puis redémarrage : la page se recharge toute seule.' : state.error}</p>}
          </div>
        </div>
      )}
      <button type="button" className="top-state" onClick={openNews} aria-haspopup="dialog" title="Voir les nouveautés de Hune">
        <span className={`status-dot ${isLive ? '' : 'is-demo'}`} aria-hidden />
        <span className="top-words">
          <span>{isLive ? 'Hune veille sur ce PC' : 'Démo · données fictives'}</span>
          <span className="top-version">{version ? <>{version}{status && <> · {status}</>}</> : 'Nouveautés'}</span>
        </span>
        {dot && <span className="news-dot"><span className="sr-only">{available ? 'Mise à jour disponible' : 'Nouveautés à lire'}</span></span>}
      </button>
      <NewsPanel info={data} newest={newest} checking={checking} onCheck={verify} updating={state} onUpdate={update} />
    </>
  )
}
