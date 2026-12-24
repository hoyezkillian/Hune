import { useState } from 'react'
import { Card, StatusDot } from '../../components/ui'
import { getAlertSettings, getPhoneLink, isLive, saveAlertSettings, testPhone } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { PhoneKind } from '../../core/types'
import { AlertLevel } from '../security/AlertLevel'
import { useAlertSettings } from '../security/useAlertSettings'
import { phoneUrl, qrPath } from './link'
import { PhoneHelp } from './PhoneHelp'

// Relier le téléphone (appli ntfy, sans compte) et choisir ce qu'il reçoit. Placée dans
// Réglages (choix du propriétaire) et dans l'assistant de premier lancement.
// Le code secret n'est demandé à Hune que pour afficher le QR code.

/** Ce que le téléphone peut recevoir, chaque type avec son interrupteur. */
const kinds: { id: PhoneKind; label: string; hint: string }[] = [
  { id: 'security', label: 'Problèmes sur mon PC', hint: 'Connexion suspecte, disque plein, sauvegarde ratée.' },
  { id: 'live', label: 'Mon live Twitch démarre', hint: 'Avec le titre et le jeu.' },
  { id: 'upload', label: 'Une vidéo est envoyée', hint: 'Sur YouTube ou TikTok, ou si l’envoi rate.' },
  { id: 'chat', label: 'Messages de mon chat Twitch', hint: 'Regroupés quand ça va vite. Les pseudos et les messages passent par le service ntfy.' },
]

const title = 'Connecte ton téléphone à Hune'

export function PhoneCard() {
  const { s, setS, readError, msg, busy, run, setLevel } = useAlertSettings()
  const [topic, setTopic] = useState<string | null>(null)
  const show = async () => setTopic((await getPhoneLink()).topic)

  const promise = (
    <>
      <p>Tu reçois une notification quand il se passe quelque chose :</p>
      <ul className="phone-promise">{kinds.map((k) => <li key={k.id}><b>{k.label}</b><span className="muted small">{k.hint}</span></li>)}</ul>
    </>
  )
  if (!isLive) return <Card anchor="phone" title={title} className="phone-card"><div className="phone-body">{promise}<p className="muted small">Se règle dans l’application Hune, sur ton PC.</p></div></Card>
  if (!s) return <Card anchor="phone" title={title} className="phone-card"><p className="muted small">{readError ? 'Hune n’a pas pu lire ce réglage. Recharge la page.' : 'Lecture des réglages…'}</p></Card>

  const link = () => run(async () => {
    setS(await saveAlertSettings({ phone: true }))
    await show()
    return 'Nouveau code créé. S’il y a un ancien abonnement Hune dans ntfy, supprime-le.'
  })
  const test = () => run(async () => {
    const err = await testPhone().catch(() => 'Hune ne répond pas. Vérifie qu’il est toujours ouvert.')
    if (err) throw new Error(`L’essai n’est pas parti : ${err}`)
    const now = (await getAlertSettings().catch(() => null)) ?? s
    setS(now)
    return `ntfy a bien reçu l’essai, pour le code qui finit par ${now.phoneHint}. Verrouille ton téléphone : la notification arrive dans une dizaine de secondes.`
  })
  const remove = () => run(async () => {
    setS(await saveAlertSettings({ phone: false }))
    setTopic(null)
    return 'Téléphone déconnecté. Tu peux aussi retirer Hune dans l’appli ntfy.'
  })
  const toggle = (id: PhoneKind, label: string) => run(async () => {
    const on = !s.phoneKinds[id]
    setS(await saveAlertSettings({ phoneKinds: { [id]: on } }))
    return `« ${label} » : ${on ? 'activé' : 'coupé'} sur ton téléphone.`
  })

  return (
    <Card
      anchor="phone" title={title} className="phone-card"
      action={s.phoneConfigured && <StatusDot status={s.phoneLastError ? 'warning' : 'ok'} label={<span className="small">activé</span>} />}
    >
      <div className="phone-body">
        {!s.phoneConfigured ? (
          <>
            {promise}
            <p className="muted small">Il suffit de l’appli gratuite ntfy, sans compte. Tu choisis ensuite ce que tu reçois ; le chat est coupé au départ. Les notifications passent par le service ntfy ; celles de ton PC ne contiennent ni nom de compte ni adresse IP.</p>
            <div className="row-buttons"><button type="button" className="button button-primary" onClick={link} disabled={busy}>Connecter mon téléphone</button></div>
          </>
        ) : (
          <>
            {topic && <PhoneCode topic={topic} />}
            <fieldset className="module-choice phone-kinds">
              <legend className="muted small">Me prévenir pour</legend>
              {kinds.map((k) => (
                <div key={k.id}>
                  <label className="check">
                    <input type="checkbox" checked={s.phoneKinds[k.id]} onChange={() => toggle(k.id, k.label)} disabled={busy} />
                    <span><b>{k.label}</b><span className="muted small">{k.hint}</span></span>
                  </label>
                  {k.id === 'security' && s.phoneKinds.security && <AlertLevel value={s.minSeverity} onChange={setLevel} busy={busy} />}
                </div>
              ))}
            </fieldset>
            {s.phoneLastError && <p className="small accent-text-warn">Dernier envoi raté : {s.phoneLastError}</p>}
            <PhoneHelp hint={s.phoneHint} />
            <div className="row-buttons">
              <button type="button" className="button button-primary button-sm" onClick={test} disabled={busy}>Tester</button>
              <button type="button" className="button button-sm" onClick={() => (topic ? setTopic(null) : run(async () => { await show(); return '' }))} disabled={busy}>{topic ? 'Cacher le code' : 'Afficher le code'}</button>
              <button type="button" className="button button-sm" onClick={remove} disabled={busy}>Déconnecter</button>
            </div>
            {s.phoneLastSent && <p className="muted small">Dernier envoi {timeAgo(s.phoneLastSent)}</p>}
          </>
        )}
        {msg?.text && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </div>
    </Card>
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
