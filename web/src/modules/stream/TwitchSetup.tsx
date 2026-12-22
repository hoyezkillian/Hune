import { useState, type FormEvent } from 'react'
import { HowTo } from '../../components/Help'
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
    <Card anchor="twitch-setup" title={compact ? 'Réglages Twitch' : 'Brancher ta chaîne Twitch'}>
      {!compact && (
        <>
          <p className="small setup-lead">Twitch demande deux codes gratuits, à créer une seule fois (environ 5 min). Ils restent sur ton PC.</p>
          <HowTo title="Où trouver ces deux codes ?">
            <ol>
              <li>Ouvre la <a href="https://dev.twitch.tv/console/apps/create" target="_blank" rel="noopener noreferrer">page développeur de Twitch</a> et connecte-toi. La double authentification doit être active.</li>
              <li>Nom : <b>Hune</b>. Catégorie : <b>Application Integration</b>. Type : <b>Confidential</b>.</li>
              <li>URL de redirection : colle cette adresse entière.<br /><code className="mono copyable">{twitchRedirect()}</code> <button type="button" className="button button-sm" onClick={() => navigator.clipboard?.writeText(twitchRedirect())}>Copier</button></li>
              <li>Ouvre l’application créée, copie le <b>Client ID</b>, puis clique sur <b>New Secret</b> et copie le <b>Client Secret</b>.</li>
            </ol>
          </HowTo>
        </>
      )}
      <form className="stack-form" onSubmit={submit}>
        <label>Nom de ta chaîne<input className="input" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} placeholder="ta_chaine" required /></label>
        <label>Client ID{clientHint && <span className="muted"> (déjà réglé : {clientHint})</span>}
          <input className="input" value={form.clientId} onChange={(e) => setForm({ ...form, clientId: e.target.value })} autoComplete="off" required={!clientHint} />
        </label>
        <label>Client Secret{clientHint && <span className="muted"> (déjà réglé)</span>}
          <input className="input" type="password" value={form.clientSecret} onChange={(e) => setForm({ ...form, clientSecret: e.target.value })} autoComplete="new-password" required={!clientHint} />
        </label>
        <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
