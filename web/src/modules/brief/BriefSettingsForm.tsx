// Heure du brief et envoi sur Discord : dans la carte du brief et dans Réglages, « Notifications ».
import { useState, type FormEvent } from 'react'
import { DiscordHowTo, Help } from '../../components/Help'
import { useAction } from '../../components/useAction'
import { send } from '../../core/api'
import type { BriefSettings } from '../../core/types'

export function BriefSettingsForm({ s, onSaved }: { s: BriefSettings; onSaved: () => void }) {
  const [hour, setHour] = useState(s.hour)
  const [discord, setDiscord] = useState(s.discord)
  const [webhook, setWebhook] = useState('')
  const save = useAction(onSaved)
  const test = useAction()

  function submit(e: FormEvent) {
    e.preventDefault()
    save.run(() => send('PUT', '/api/brief/settings', { hour, discord, ...(webhook.trim() ? { webhook: webhook.trim() } : {}) }).then(() => setWebhook('')), 'Enregistré.')
  }

  return (
    <form data-anchor="brief-setup" className="backup-form brief-settings" onSubmit={submit}>
      <label>Heure du brief
        <select className="input" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h} h</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={discord} onChange={(e) => setDiscord(e.target.checked)} /> L’envoyer aussi dans Discord</label>
      {discord && (
        <label><span>Lien du salon Discord <Help term="webhook" /></span>{s.discordHint && <span> · actuel : {s.discordHint}</span>}
          <input className="input" value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" autoComplete="off" />
        </label>
      )}
      {discord && <DiscordHowTo />}
      {s.discordError && <p className="accent-text-warn small">Dernier envoi Discord : {s.discordError}</p>}
      <div className="row-buttons">
        <button type="submit" className="button button-primary button-sm" disabled={save.busy}>Enregistrer</button>
        {s.discord && s.discordHint && <button type="button" className="button button-sm" disabled={test.busy} onClick={() => test.run(() => send('POST', '/api/brief', { discord: true }), 'Brief envoyé dans Discord.')}>Envoyer le brief maintenant</button>}
      </div>
      {(save.msg ?? test.msg) && <p className={`small ${(save.msg ?? test.msg)!.ok ? 'muted' : 'accent-text-warn'}`}>{(save.msg ?? test.msg)!.text}</p>}
    </form>
  )
}
