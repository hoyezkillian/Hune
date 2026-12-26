import { useState, type FormEvent } from 'react'
import { DiscordHowTo, Help } from '../../components/Help'
import { Card, StatusDot } from '../../components/ui'
import { getAlertSettings, isLive, saveAlertSettings, testAlert } from '../../core/api'
import { timeAgo } from '../../core/format'
import { goTo } from '../../core/goto'
import type { AlertSettings } from '../../core/types'
import { AlertLevel } from './AlertLevel'
import { useAlertSettings, type Run } from './useAlertSettings'

// Où Hune prévient en cas de problème : le téléphone, réglé dans Réglages (PhoneCard), et,
// pour ceux qui l'ont déjà, un salon Discord. Le webhook ne revient jamais en entier dans la page.

/** `discordOnly` : à côté de la carte du téléphone (Réglages, premier lancement), elle ne le répète pas. */
export function AlertsCard({ discordOnly = false }: { discordOnly?: boolean }) {
  const { s, setS, readError, msg, busy, run, setLevel } = useAlertSettings()

  if (!isLive) {
    if (discordOnly) return null
    return (
      <Card anchor="alerts" title="Alertes" flush>
        <p className="empty muted small">Dans l’application, Hune te prévient sur ton téléphone en cas de problème.</p>
      </Card>
    )
  }
  if (!s) return <Card anchor="alerts" title="Alertes" flush><p className="empty muted small">{readError ? 'Hune n’a pas pu lire ce réglage. Recharge la page.' : 'Lecture des réglages…'}</p></Card>

  const phone = s.phoneConfigured && s.phoneKinds.security
  const on = (phone && !discordOnly) || s.discordConfigured
  const failing = Boolean((phone && !discordOnly && s.phoneLastError) || s.lastError)
  return (
    <Card
      anchor="alerts" title={discordOnly ? 'Alertes sur Discord' : 'Alertes'} flush
      action={(on || !discordOnly) && <StatusDot status={on && !failing ? 'ok' : 'warning'} label={<span className="small">{on ? 'actives' : 'coupées'}</span>} />}
    >
      <div className="alerts-form">
        {!discordOnly && <div className="alerts-phone">
          <p className="small">{phone ? 'Ton téléphone reçoit les alertes.' : 'Un problème sur ton PC ? Sois prévenu sur ton téléphone.'}</p>
          <button type="button" className="button button-sm" onClick={() => goTo('settings', ['phone'])}>{s.phoneConfigured ? 'Régler' : 'Connecter mon téléphone'}</button>
        </div>}
        <details className="howto" open={s.discordConfigured || undefined}>
          <summary>{discordOnly ? 'Relier un salon (facultatif)' : 'Aussi sur Discord (facultatif)'}</summary>
          <div className="howto-body alerts-discord">
            <DiscordPart s={s} setS={setS} run={run} busy={busy} />
            {s.discordConfigured && <AlertLevel value={s.minSeverity} onChange={setLevel} busy={busy} />}
          </div>
        </details>
        {msg?.text && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </div>
    </Card>
  )
}

interface PartProps { s: AlertSettings; setS: (s: AlertSettings) => void; run: Run; busy: boolean }

function DiscordPart({ s, setS, run, busy }: PartProps) {
  const [hook, setHook] = useState('')
  const save = (e: FormEvent) => {
    e.preventDefault()
    run(async () => {
      setS(await saveAlertSettings({ discordWebhook: hook.trim() }))
      setHook('')
      return 'Enregistré. Clique sur « Tester » pour vérifier.'
    })
  }
  const test = () => run(async () => {
    const err = await testAlert()
    setS((await getAlertSettings()) ?? s)
    if (err) throw new Error(err)
    return 'Message d’essai envoyé : regarde ton salon Discord.'
  })
  const remove = () => run(async () => {
    setS(await saveAlertSettings({ discordWebhook: '' }))
    return 'Alertes Discord coupées.'
  })

  if (s.discordConfigured) {
    return (
      <>
        <p className="small">
          Salon relié <span className="mono">{s.discordHint}</span>
          {s.fromEnv && <span className="muted"> (réglé par HUNE_DISCORD_WEBHOOK)</span>}
          {s.lastSent && <span className="muted"> · dernier envoi {timeAgo(s.lastSent)}</span>}
        </p>
        {s.lastError && <p className="small accent-text-warn">Dernier envoi raté : {s.lastError}</p>}
        <div className="row-buttons">
          <button type="button" className="button button-sm" onClick={test} disabled={busy}>Tester Discord</button>
          {!s.fromEnv && <button type="button" className="button button-sm" onClick={remove} disabled={busy}>Retirer Discord</button>}
        </div>
      </>
    )
  }
  return (
    <form onSubmit={save}>
      <p className="small">Colle le lien d’un salon Discord <Help term="webhook" /></p>
      <input
        type="password"
        className="input"
        placeholder="https://discord.com/api/webhooks/…"
        value={hook}
        onChange={(e) => setHook(e.target.value)}
        autoComplete="new-password"
        aria-label="Lien du salon Discord (webhook)"
      />
      <DiscordHowTo />
      <button type="submit" className="button button-sm" disabled={busy || !hook.trim()}>Enregistrer</button>
    </form>
  )
}
