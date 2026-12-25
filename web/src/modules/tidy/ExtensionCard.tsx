// Ajouter l'extension de Hune au navigateur : la seule façon de voir et de fermer des onglets.
// Elle n'est pas dans les boutiques d'extensions : il faut glisser son dossier une fois.
import { useState } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, prepareExtension } from '../../core/api'
import type { TidyBrowser } from '../../core/types'

const pageOf: Record<string, string> = { chrome: 'chrome://extensions', msedge: 'edge://extensions', brave: 'brave://extensions', vivaldi: 'vivaldi://extensions', opera: 'opera://extensions' }

export function ExtensionCard({ browsers }: { browsers: TidyBrowser[] }) {
  const missing = browsers.filter((b) => b.supported && !b.connected)
  const [name, setName] = useState(missing[0]?.name ?? 'chrome')
  const [folder, setFolder] = useState('')
  const [copied, setCopied] = useState(false)
  const prepare = useAction()
  const browser = missing.find((b) => b.name === name) ?? missing[0]
  if (!browser) return null
  const page = pageOf[browser.name]
  const copy = () => navigator.clipboard.writeText(page).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }).catch(() => {})
  return (
    <Card title="Range aussi tes onglets" anchor="tidy-tabs" className="mt">
      <p>Hune ne peut pas voir tes onglets tout seul. Ajoute sa petite extension une fois, et il les met de côté pour toi.</p>
      {missing.length > 1 && (
        <div className="row-buttons tidy-browsers" role="group" aria-label="Navigateur">
          {missing.map((b) => <button key={b.name} type="button" className="button button-sm" aria-pressed={b === browser} onClick={() => setName(b.name)}>{b.label}</button>)}
        </div>
      )}
      <ol className="tidy-steps">
        <li>
          <button type="button" className="button button-primary button-sm" disabled={prepare.busy || !isLive}
            onClick={() => prepare.run(async () => setFolder((await prepareExtension()).folder))}>Ouvrir le dossier de l’extension</button>
          {folder && <span className="muted small">Dossier : <code>{folder}</code></span>}
        </li>
        <li><span>Dans {browser.label}, ouvre la page <code>{page}</code></span> <button type="button" className="button button-sm" onClick={copy}>{copied ? 'Copié' : 'Copier'}</button></li>
        <li><span>Active <b>Mode développeur</b> sur cette page.</span></li>
        <li><span>Glisse le dossier <b>extension-navigateur</b> sur la page. S’il ne s’ajoute pas, clique sur <b>Charger l’extension non empaquetée</b> et choisis ce dossier.</span></li>
      </ol>
      <p className="muted small">Tes onglets restent sur ton PC. L’extension ne lit pas le contenu des pages et ne voit pas la navigation privée. Garde son dossier : sans lui, elle s’arrête. Ton navigateur peut te rappeler que le mode développeur est actif.</p>
      {!isLive && <p className="muted small">Démo : l’extension s’ajoute depuis l’application.</p>}
      {prepare.msg && !prepare.msg.ok && <p className="accent-text-warn small">{prepare.msg.text}</p>}
    </Card>
  )
}
