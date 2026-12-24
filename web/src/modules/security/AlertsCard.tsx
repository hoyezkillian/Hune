import { useEffect, useState, type FormEvent } from 'react'
import { DiscordHowTo, Help } from '../../components/Help'
import { Card, StatusDot } from '../../components/ui'
import { getAlertSettings, getPhoneLink, isLive, saveAlertSettings, testAlert, testPhone } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { AlertSettings } from '../../core/types'
import { phoneUrl, qrPath } from '../phone/link'

// Où Hune prévient en cas de problème : le téléphone (appli ntfy, sans compte) et, pour ceux
// qui l'ont déjà, un salon Discord. Le webhook ne revient jamais en entier dans la page ; le
// code du téléphone n'est demandé que pour afficher le QR code.

type Run = (action: () => Promise<string>) => void

export function AlertsCard() {
  const [s, setS] = useState<AlertSettings | null>(null)
  const [readError, setReadError] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getAlertSettings().then(setS).catch(() => setReadError(true))
  }, [])

  const run: Run = async (action) => {
    setBusy(true)
    setMsg(null)
    try {
      setMsg({ ok: true, text: await action() })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  const level = (minSeverity: AlertSettings['minSeverity']) => run(async () => {
    setS(await saveAlertSettings({ minSeverity }))
    return minSeverity === 'warning' ? 'Tu recevras aussi les points à surveiller.' : 'Tu ne recevras que les urgences.'
  })

  if (!isLive) {
    return (
      <Card anchor="alerts" title="Alertes" flush>
        <p className="empty muted small">Dans l’application, Hune te prévient sur ton téléphone en cas de problème.</p>
      </Card>
    )
  }
  if (!s) return <Card anchor="alerts" title="Alertes" flush><p className="empty muted small">{readError ? 'Hune n’a pas pu lire ce réglage. Recharge la page.' : 'Lecture des réglages…'}</p></Card>

  const on = s.phoneConfigured || s.discordConfigured
  const failing = Boolean(s.phoneLastError || s.lastError)
  return (
    <Card
      anchor="alerts" title="Alertes" flush
      action={<StatusDot status={on && !failing ? 'ok' : 'warning'} label={<span className="small">{on ? 'actives' : 'coupées'}</span>} />}
    >
      <div className="alerts-form">
        <PhonePart s={s} setS={setS} run={run} busy={busy} />
        {on && (
          <div className="segmented" role="group" aria-label="Niveau des alertes">
            <button type="button" className={s.minSeverity === 'critical' ? 'is-active' : ''} aria-pressed={s.minSeverity === 'critical'} onClick={() => level('critical')} disabled={busy}>Urgences</button>
            <button type="button" className={s.minSeverity === 'warning' ? 'is-active' : ''} aria-pressed={s.minSeverity === 'warning'} onClick={() => level('warning')} disabled={busy}>Tout</button>
          </div>
        )}
        {msg?.text && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
        <details className="howto" open={s.discordConfigured || undefined}>
          <summary>Aussi sur Discord (facultatif)</summary>
          <div className="howto-body alerts-discord"><DiscordPart s={s} setS={setS} run={run} busy={busy} /></div>
        </details>
      </div>
    </Card>
  )
}

interface PartProps { s: AlertSettings; setS: (s: AlertSettings) => void; run: Run; busy: boolean }

function PhonePart({ s, setS, run, busy }: PartProps) {
  const [topic, setTopic] = useState<string | null>(null)
  const show = async () => setTopic((await getPhoneLink()).topic)

  const link = () => run(async () => {
    setS(await saveAlertSettings({ phone: true }))
    await show()
    return ''
  })
  const test = () => run(async () => {
    const err = await testPhone()
    setS((await getAlertSettings()) ?? s)
    if (err) throw new Error(err)
    return 'Notification envoyée : regarde ton téléphone.'
  })
  const remove = () => run(async () => {
    setS(await saveAlertSettings({ phone: false }))
    setTopic(null)
    return 'Notifications du téléphone coupées. Tu peux aussi retirer Hune dans l’appli ntfy.'
  })

  if (!s.phoneConfigured) {
    return (
      <>
        <p className="small">Reçois une notification sur ton téléphone si ton PC a un problème. Il suffit d’une appli gratuite, sans compte.</p>
        <p className="muted small">Les alertes passent par le service ntfy, sans tes noms de compte ni adresses IP.</p>
        <div className="row-buttons"><button type="button" className="button button-primary button-sm" onClick={link} disabled={busy}>Relier mon téléphone</button></div>
      </>
    )
  }
  return (
    <>
      <p className="small">
        Notifications du téléphone activées
        {s.phoneLastSent && <span className="muted"> · dernier envoi {timeAgo(s.phoneLastSent)}</span>}
      </p>
      {s.phoneLastError && <p className="small accent-text-warn">Dernier envoi raté : {s.phoneLastError}</p>}
      {topic && <PhoneCode topic={topic} />}
      <div className="row-buttons">
        <button type="button" className="button button-primary button-sm" onClick={test} disabled={busy}>Tester</button>
        <button type="button" className="button button-sm" onClick={() => (topic ? setTopic(null) : run(async () => { await show(); return '' }))} disabled={busy}>{topic ? 'Cacher le code' : 'Afficher le code'}</button>
        <button type="button" className="button button-sm" onClick={remove} disabled={busy}>Retirer</button>
      </div>
    </>
  )
}

function PhoneCode({ topic }: { topic: string }) {
  const qr = qrPath(phoneUrl(topic))
  return (
    <div className="phone-link">
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code à scanner avec ton téléphone" shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="#fff" />
        <path d={qr.d} fill="#000" />
      </svg>
      <div>
        <p className="small"><b>Scanne ce code</b> avec l’appareil photo de ton téléphone, puis suis les étapes.</p>
        <p className="muted small">Ou abonne-toi à ce nom dans l’appli ntfy : <code className="mono copyable">{topic}</code></p>
        <p className="muted small">Ne le partage pas : il donne accès à tes alertes.</p>
      </div>
    </div>
  )
}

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
