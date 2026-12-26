// HUNE Gaming, onglet « En jeu » : activer le panneau, choisir sa touche et ce qui reste à l'écran.
import { useState } from 'react'
import { Fold, HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, openPanel, savePanel, saveShortcuts, usePanel, useShortcuts } from '../../core/api'
import { Choice } from '../settings/fields'
import { showKeys } from '../stream/keys'
import { ActionRow } from '../stream/ShortcutsPanel'
import { LookForm } from './LookForm'
import { ChatPanel, Panel } from './Panel'
import { useHuneTheme } from './useHuneTheme'

const TOGGLE = 'panel:toggle'
const DEFAULT_KEYS = 'Ctrl+Shift+H'

const options: { id: 'keep' | 'hidden'; label: string; hint: string }[] = [
  { id: 'keep', label: 'Garder une vignette à l’écran en jouant', hint: 'En refermant le panneau, une version discrète reste affichée. Tes clics passent au travers.' },
  { id: 'hidden', label: 'Invisible pour tes spectateurs', hint: 'OBS et les captures d’écran ne montrent pas le panneau.' },
]

export function PanelCard() {
  const { data: panel, reload } = usePanel()
  const { data: keys, reload: reloadKeys } = useShortcuts()
  const [choosing, setChoosing] = useState(false)
  const [view, setView] = useState<'open' | 'kept'>('open') // démo
  const save = useAction(() => { reload(); reloadKeys() })
  const theme = useHuneTheme()
  if (!panel) return null
  const settings = { ...panel.settings, theme }
  const toggle = keys?.actions.find((a) => a.id === TOGGLE)
  const setKeys = (k: string) => save.run(() => saveShortcuts({ [TOGGLE]: k }))

  return (
    <Card anchor="panel" title="Hune par-dessus ton jeu" className="shortcuts panel-card">
      <p>Baisse la musique, change de scène ou lis ton chat sans quitter ta partie. Une touche ouvre le panneau, la même te ramène au jeu.</p>
      {!panel.available && <p className="notice small">Le panneau s’affiche quand Hune est ouvert sur un PC Windows.</p>}
      {panel.error && <p className="notice small" role="alert">{panel.error}</p>}
      {panel.error && panel.detail && <Fold id="panel-error" title="Détails techniques" hint="La raison exacte, utile pour signaler le problème"><p className="mono small">{panel.detail}</p></Fold>}
      {panel.minimized && <p className="notice small">Ton jeu s’est réduit à l’ouverture du panneau. Dans ses options d’affichage, choisis « fenêtré sans bordure ».</p>}

      {panel.available && toggle && (
        <>
          {toggle.keys || choosing ? (
            <ul>
              <ActionRow action={toggle} enabled={keys?.keyboard ?? false} choosing={choosing} busy={save.busy}
                onChoose={() => { save.clear(); setChoosing(true) }} onCancel={() => setChoosing(false)}
                onSave={(k) => { setChoosing(false); setKeys(k) }} />
            </ul>
          ) : (
            <div className="row-buttons">
              <button type="button" className="button button-primary" data-tour="panel" disabled={save.busy} onClick={() => setKeys(DEFAULT_KEYS)}>Activer avec {showKeys(DEFAULT_KEYS).join(' + ')}</button>
              <button type="button" className="button" onClick={() => setChoosing(true)}>Choisir une autre touche</button>
            </div>
          )}
          {isLive && <button type="button" className="button button-sm" data-tour="panel" disabled={save.busy} onClick={() => save.run(openPanel)}>Essayer maintenant</button>}
          {save.msg && !save.msg.ok && <p className="accent-text-warn small" role="alert">{save.msg.text}</p>}

          <div className="panel-options">
            {options.map((o) => (
              <label key={o.id} className="check">
                <input type="checkbox" checked={panel.settings[o.id]} disabled={save.busy} onChange={() => save.run(() => savePanel({ [o.id]: !panel.settings[o.id] }))} />
                <span><b>{o.label}</b><span className="muted small">{o.hint}</span></span>
              </label>
            ))}
          </div>
          <Fold id="panel-look" title="Personnaliser la vignette" hint="Le fond, l’opacité, ta caméra, le chat et leur place"><LookForm settings={settings} onSettings={reload} /></Fold>
        </>
      )}

      {!isLive && (
        <figure className="panel-demo">
          <Choice label="Ce que tu vois" value={view} options={[{ value: 'open', text: 'Panneau ouvert' }, { value: 'kept', text: 'Pendant le jeu' }]} onChange={setView} />
          <div style={{ opacity: settings.opacity / 100 }}>
            <Panel state={view} minimized={false} settings={settings} onSettings={reload} tell={() => {}} />
            {settings.layout === 'split' && settings.cam && settings.keepChat && <ChatPanel state="kept" minimized={false} settings={settings} onSettings={reload} tell={() => {}} />}
          </div>
          <figcaption className="muted small">Essaie-le : ici, les données sont fausses et rien ne bouge sur ton PC.</figcaption>
        </figure>
      )}

      <HowTo title="Je ne vois rien en jeu">
        <ol>
          <li>Dans les options d’affichage du jeu, choisis <b>fenêtré sans bordure</b> (ou « plein écran fenêtré »).</li>
          <li>Rouvre le panneau avec ta touche.</li>
        </ol>
        <p>Certains jeux gardent l’écran pour eux seuls en plein écran classique : aucune fenêtre ne peut alors passer devant.</p>
      </HowTo>
      <HowTo title="Est-ce risqué avec un anti-triche ?">
        <p>Le panneau est une simple fenêtre posée devant le jeu. Hune n’ajoute rien dans le jeu et ne lit pas sa mémoire. Chaque éditeur garde ses propres règles : en cas de doute, ferme le panneau pour jouer en classé.</p>
      </HowTo>
    </Card>
  )
}
