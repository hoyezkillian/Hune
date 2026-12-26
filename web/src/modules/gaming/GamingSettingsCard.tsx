import { useState, type FormEvent } from 'react'
import { Help, HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { saveGamingSettings } from '../../core/api'
import type { GamingSettings } from '../../core/types'

/**
 * Comptes Steam et YouTube de HUNE Gaming. Les clés partent dans l'agent (gaming.json) et ne
 * reviennent jamais : la page sait seulement si elles sont réglées. L'IA est dans AISettingsCard.
 */
export function GamingSettingsCard({ s, onSaved }: { s: GamingSettings; onSaved: () => void }) {
  const [steamKey, setSteamKey] = useState('')
  const [steamId, setSteamId] = useState(s.steamId)
  const [ytKey, setYtKey] = useState('')
  const { busy, msg, run } = useAction(onSaved)
  const save = (e: FormEvent) => {
    e.preventDefault()
    void run(() => saveGamingSettings({
      steamId,
      ...(steamKey.trim() ? { steamApiKey: steamKey } : {}),
      ...(ytKey.trim() ? { youtubeApiKey: ytKey } : {}),
    }).then(() => { setSteamKey(''); setYtKey('') }), 'Réglages enregistrés.')
  }
  const remove = (field: 'steamApiKey' | 'youtubeApiKey') => run(() => saveGamingSettings({ [field]: '' }), 'Clé retirée.')

  return (
    <Card anchor="gaming-setup" title="Steam et YouTube">
      <form className="stack-form settings-grid" onSubmit={save}>
        <fieldset>
          <legend>Steam <span className="muted small">(facultatif)</span></legend>
          <label><span>Clé Steam <Help term="steamKey" /></span> {s.steamKey && <span className="muted">réglée · <button type="button" className="linklike" onClick={() => remove('steamApiKey')}>retirer</button></span>}
            <input className="input" type="password" value={steamKey} onChange={(e) => setSteamKey(e.target.value)} placeholder={s.steamKey ? '•••••••• (laisser vide pour garder)' : 'steamcommunity.com/dev/apikey'} autoComplete="new-password" />
          </label>
          <label>Numéro de compte (SteamID) <span className="muted">vide = le compte de ce PC</span>
            <input className="input" value={steamId} onChange={(e) => setSteamId(e.target.value)} placeholder="7656119…" />
          </label>
          <HowTo title="Où trouver cette clé ?">
            <ol>
              <li>Ouvre <a href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noopener noreferrer">la page des clés Steam</a> et connecte-toi.</li>
              <li>Nom de domaine : écris <b>localhost</b>, valide, puis copie la clé.</li>
              <li>Dans la confidentialité de ton profil Steam, mets <b>Détails des jeux</b> en public.</li>
            </ol>
          </HowTo>
        </fieldset>
        <fieldset>
          <legend>YouTube <span className="muted small">(facultatif)</span></legend>
          <label><span>Clé YouTube <Help term="youtubeKey" /></span> {s.youtubeKey && <span className="muted">réglée · <button type="button" className="linklike" onClick={() => remove('youtubeApiKey')}>retirer</button></span>}
            <input className="input" type="password" value={ytKey} onChange={(e) => setYtKey(e.target.value)} placeholder={s.youtubeKey ? '•••••••• (laisser vide pour garder)' : 'console.cloud.google.com'} autoComplete="new-password" />
          </label>
          <HowTo title="Où trouver cette clé ?">
            <ol>
              <li>Sur <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud</a>, crée un projet nommé <b>Hune</b>.</li>
              <li>Active <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener noreferrer">YouTube Data API v3</a>.</li>
              <li>Dans <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Identifiants</a>, crée une <b>clé API</b> et copie-la.</li>
            </ol>
          </HowTo>
        </fieldset>
        <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
