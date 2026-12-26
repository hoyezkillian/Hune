// Réglages, section Intelligence artificielle : le micro de l'Assistant et sa touche.
import { useState } from 'react'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { installVoice, isLive, openWindowsSettings, saveShortcuts, saveVoice, useShortcuts, useVoiceSettings } from '../../core/api'
import { Choice, Row } from '../settings/fields'
import { showKeys } from '../stream/keys'
import { ActionRow } from '../stream/ShortcutsPanel'
import { modelNames, VoiceProgress, VoiceSetup } from './VoiceSetup'
import './voice.css'

const TOGGLE = 'voice:toggle'
/** Ni Ctrl + Maj + Espace, que beaucoup de jeux utilisent (s'accroupir, courir, sauter) */
const DEFAULT_KEYS = 'Ctrl+Alt+V'

export function VoiceCard() {
  const { data, reload } = useVoiceSettings()
  const save = useAction(reload)
  if (!data) return <Card anchor="voice" title="Parler à Hune"><p className="muted small">Lecture des réglages…</p></Card>
  const { state, settings, devices } = data
  return (
    <Card anchor="voice" title="Parler à Hune" className="shortcuts voice-card">
      {!state.available ? <p className="notice small">Le micro marche quand Hune est ouvert sur un PC Windows.</p>
        : !state.on ? <VoiceSetup />
          : (
            <>
              <p>Clique sur le micro de l’Assistant, ou appuie sur ta touche, puis parle. Hune s’arrête d’écouter dès que tu te tais.</p>
              <VoiceKey />
              <ul className="settings-list">
                <Row label="Micro" hint="Celui que Hune écoute.">
                  <select className="input" aria-label="Micro" value={settings.device} disabled={save.busy} onChange={(e) => { const device = e.target.value; void save.run(() => saveVoice({ device })) }}>
                    <option value="">Celui de Windows</option>
                    {settings.device && !devices.includes(settings.device) && <option value={settings.device}>{settings.device}</option>}
                    {devices.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </Row>
                <Row label="Façon d’écrire" hint="Précis comprend mieux. Rapide répond plus vite sur un PC modeste.">
                  <Choice label="Façon d’écrire" value={settings.model} options={[{ value: 'precise', text: modelNames.precise }, { value: 'fast', text: modelNames.fast }]} onChange={(m) => { void save.run(() => installVoice(m)) }} />
                </Row>
                <Row label="Petit son avec la touche" hint="Pour savoir, sans regarder, quand le micro s’allume et se coupe.">
                  <Choice label="Petit son avec la touche" value={settings.sound} options={[{ value: true, text: 'Oui' }, { value: false, text: 'Non' }]} onChange={(sound) => { void save.run(() => saveVoice({ sound })) }} />
                </Row>
              </ul>
              {state.phase === 'installing' && <VoiceProgress step={state.step} progress={state.progress} />}
              <div className="row-buttons">
                <button type="button" className="button button-sm" disabled={save.busy} onClick={() => save.run(() => saveVoice({ on: false }))}>Désactiver le micro</button>
              </div>
            </>
          )}
      {state.on && state.error && <p className="accent-text-warn small" role="alert">{state.error}</p>}
      {save.msg && !save.msg.ok && <p className="accent-text-warn small" role="alert">{save.msg.text}</p>}
      <HowTo title="Où va ma voix ?">
        <p>Nulle part. Ta phrase est écrite sur ce PC, puis le son est effacé. Internet ne sert qu’une fois, pour télécharger de quoi comprendre ta voix.</p>
        <p>Si tu as branché une IA en ligne, elle peut recevoir le texte d’une question que Hune ne sait pas traiter seul, comme quand tu l’écris. Jamais le son.</p>
      </HowTo>
      <HowTo title="Hune m’entend mal">
        <ol>
          <li>Vérifie que c’est le bon micro, et qu’il n’est pas coupé.</li>
          <li>Autorise les applis à s’en servir dans Windows. {isLive && state.available && <button type="button" className="linklike" onClick={() => { openWindowsSettings('microphone').catch(() => {}) }}>Ouvrir les paramètres du micro</button>}</li>
          <li>Parle normalement, d’une traite. Un casque évite que Hune entende ton jeu.</li>
        </ol>
      </HowTo>
    </Card>
  )
}

function VoiceKey() {
  const { data, reload } = useShortcuts()
  const [choosing, setChoosing] = useState(false)
  const save = useAction(reload)
  const action = data?.actions.find((a) => a.id === TOGGLE)
  if (!action) return null
  const setKeys = (k: string) => save.run(() => saveShortcuts({ [TOGGLE]: k }))
  return (
    <>
      {action.keys || choosing ? (
        <ul>
          <ActionRow action={action} enabled={data?.keyboard ?? false} choosing={choosing} busy={save.busy}
            onChoose={() => { save.clear(); setChoosing(true) }} onCancel={() => setChoosing(false)}
            onSave={(k) => { setChoosing(false); void setKeys(k) }} />
        </ul>
      ) : (
        <div className="notice voice-key">
          <p>Pour parler en plein jeu, choisis une touche. La réponse s’affiche par-dessus ta partie.</p>
          <div className="row-buttons">
            <button type="button" className="button button-primary button-sm" disabled={save.busy} onClick={() => setKeys(DEFAULT_KEYS)}>Utiliser {showKeys(DEFAULT_KEYS).join(' + ')}</button>
            <button type="button" className="button button-sm" onClick={() => setChoosing(true)}>Choisir une autre touche</button>
          </div>
        </div>
      )}
      {save.msg && !save.msg.ok && <p className="accent-text-warn small" role="alert">{save.msg.text}</p>}
    </>
  )
}
