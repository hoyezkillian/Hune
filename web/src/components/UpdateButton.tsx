import { useState } from 'react'
import { applyUpdate, checkUpdateNow, isLive, useUpdate } from '../core/api'
import { setPrefs } from '../core/prefs'
import type { UpdateInfo } from '../core/types'
import { IconDownload } from './icons'

// Bas de la barre latérale, juste au-dessus du trait : la version de Hune, toujours
// visible, et le bouton « Mettre à jour » quand une release plus récente existe sur GitHub.
// L'agent télécharge alors le nouveau .exe, le met à la place de l'ancien et redémarre.
export function UpdateButton() {
  const { data: polled } = useUpdate()
  const [checked, setChecked] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' })
  const data = checked ?? polled

  // Site de démo : pas d'agent, on affiche la dernière version publiée au moment du build.
  if (!isLive) {
    return __APP_VERSION__ ? <p className="side-version">Hune {__APP_VERSION__} · démo</p> : null
  }
  if (!data) return null
  const info = data

  async function verify() {
    setChecking(true)
    try {
      setChecked(await checkUpdateNow())
    } catch {
      /* l'agent ne répond pas : on garde l'affichage actuel */
    } finally {
      setChecking(false)
    }
  }

  if (!data.available) {
    const status = data.store ? 'Microsoft Store' : !data.supported ? 'développement' : checking ? 'vérification…' : data.error ? 'vérification impossible' : 'à jour'
    return (
      <p className="side-version" title={data.store ? 'Windows met Hune à jour tout seul.' : data.error || undefined}>
        Hune {data.current} · {status}
        {data.supported && (
          <button type="button" className="side-check" onClick={verify} disabled={checking} title="Vérifier s’il existe une nouvelle version" aria-label="Vérifier les mises à jour">↻</button>
        )}
      </p>
    )
  }

  async function onClick() {
    setPrefs({ menu: true }) // menu réduit : l'ouvrir pour voir l'avancement
    setState({ busy: true, error: '' })
    try {
      await applyUpdate(info.current)
    } catch (e) {
      setState({ busy: false, error: (e as Error).message })
    }
  }

  return (
    <div className="side-update">
      <button type="button" className="button button-primary button-sm" onClick={onClick} disabled={state.busy}>
        <IconDownload />
        <span>{state.busy ? 'Installation…' : `Mettre à jour (${data.latest})`}</span>
      </button>
      <p className="muted small" role="status">
        {state.busy ? 'Téléchargement puis redémarrage : la page se recharge toute seule.' : state.error || `Version actuelle : ${data.current}`}
      </p>
    </div>
  )
}
