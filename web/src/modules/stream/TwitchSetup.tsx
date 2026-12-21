import { useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { saveTwitchSettings } from '../../core/api'
import { twitchRedirect } from './twitchRedirect'

/**
 * Branchement de la chaîne. Twitch exige une « application » (gratuite) pour lire
 * son API : identifiant client + secret. Le secret part dans l'agent et ne revient jamais.
 */
export function TwitchSetup({ channel, clientHint, onSaved, compact = false }: { channel: string; clientHint: string; onSaved: () => void; compact?: boolean }) {
  const [form, setForm] = useState({ channel, clientId: '', clientSecret: '' })
  const { busy, msg, run } = useAction(onSaved)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    run(() => saveTwitchSettings({
      channel: form.channel,
      ...(form.clientId.trim() ? { clientId: form.clientId } : {}),
      ...(form.clientSecret.trim() ? { clientSecret: form.clientSecret } : {}),
    }), 'Enregistré : lecture de la chaîne en cours…')
  }

  return (
    <Card title={compact ? 'Réglages Twitch' : 'Brancher ta chaîne Twitch'}>
      {!compact && (
        <ol className="steps small">
          <li>Va sur <a href="https://dev.twitch.tv/console/apps/create" target="_blank" rel="noopener noreferrer">dev.twitch.tv/console</a> (connecte-toi avec ton compte Twitch, la double authentification doit être active).</li>
          <li>« Register Your Application » : nom <span className="mono">Hune</span>, URL de redirection <span className="mono">{twitchRedirect()}</span> <button type="button" className="button button-sm" onClick={() => navigator.clipboard?.writeText(twitchRedirect())}>Copier</button> (l’adresse entière, port et chemin compris), catégorie <i>Application Integration</i>, type <i>Confidential</i>.</li>
          <li>Ouvre l’application créée : copie le <b>Client ID</b>, puis clique « New Secret » et copie le <b>Client Secret</b>.</li>
          <li>Colle-les ci-dessous avec le nom de ta chaîne. Le secret reste sur ta machine (fichier <span className="mono">twitch.json</span>).</li>
        </ol>
      )}
      <form className="stack-form" onSubmit={submit}>
        <label>Chaîne<input className="input" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} placeholder="keywoz" required /></label>
        <label>Client ID{clientHint && <span className="muted"> (actuel {clientHint}, laisser vide pour garder)</span>}
          <input className="input" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} autoComplete="off" required={!clientHint} />
        </label>
        <label>Client Secret{clientHint && <span className="muted"> (laisser vide pour garder)</span>}
          <input className="input" type="password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} autoComplete="new-password" required={!clientHint} />
        </label>
        <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
