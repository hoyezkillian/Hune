// OBS à la main, annonce Discord et rapport : dans le Mode Live et dans Réglages, « Comptes et services ».
import { useState, type FormEvent } from 'react'
import { DiscordHowTo, Help, HowTo } from '../../components/Help'
import { useAction } from '../../components/useAction'
import { send } from '../../core/api'
import type { LiveSettings } from '../../core/types'

export function LiveSettingsForm({ s, onSaved }: { s: LiveSettings; onSaved: () => void }) {
  const [obsAddr, setObsAddr] = useState(s.obsAddr)
  const [obsPassword, setObsPassword] = useState('')
  const [announce, setAnnounce] = useState(s.announce)
  const [announceWebhook, setAnnounceWebhook] = useState('')
  const [announceText, setAnnounceText] = useState(s.announceText)
  const [recap, setRecap] = useState(s.recap)
  const [recapWebhook, setRecapWebhook] = useState('')
  const save = useAction(onSaved)
  const [testing, setTesting] = useState(false)
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    save.run(() => send('PUT', '/api/live/settings', {
      obsAddr, announce, announceText, recap,
      ...(obsPassword ? { obsPassword } : {}),
      ...(announceWebhook.trim() ? { announceWebhook: announceWebhook.trim() } : {}),
      ...(recapWebhook.trim() ? { recapWebhook: recapWebhook.trim() } : {}),
    }))
  }
  async function tryIt(what: 'obs' | 'announce' | 'recap') {
    setTesting(true)
    setTestMsg(null)
    try {
      const r = await send<{ message: string }>('POST', '/api/live/test', { what })
      setTestMsg({ ok: true, text: r.message })
    } catch (e) {
      setTestMsg({ ok: false, text: (e as Error).message })
    } finally {
      setTesting(false)
    }
  }

  return (
    <form className="backup-form live-settings" onSubmit={submit}>
      <fieldset>
        <legend>OBS Studio <Help term="obs" /></legend>
        <HowTo title="Où trouver ce mot de passe ?">
          <ol>
            <li>Dans OBS, ouvre <b>Outils</b>, puis <b>Paramètres du serveur WebSocket</b>.</li>
            <li>Coche <b>Activer le serveur WebSocket</b>.</li>
            <li>Clique sur <b>Afficher les informations de connexion</b> et copie le mot de passe.</li>
          </ol>
        </HowTo>
        <div className="form-row">
          <label>Adresse<input className="input" value={obsAddr} onChange={(e) => setObsAddr(e.target.value)} placeholder="localhost:4455" /></label>
          <label>Mot de passe{s.obsPassword && <span> · enregistré</span>}<input className="input" type="password" value={obsPassword} onChange={(e) => setObsPassword(e.target.value)} autoComplete="off" /></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Annonce sur Discord <Help term="webhook" /></legend>
        <label className="check"><input type="checkbox" checked={announce} onChange={(e) => setAnnounce(e.target.checked)} /> Prévenir mon serveur quand je lance un live</label>
        <label>Lien du salon d’annonces{s.announceHint && <span> · actuel : {s.announceHint}</span>}<input className="input" value={announceWebhook} onChange={(e) => setAnnounceWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" autoComplete="off" /></label>
        <label>Message<textarea className="input" rows={3} value={announceText} onChange={(e) => setAnnounceText(e.target.value)} /></label>
        <span className="muted small">Hune remplace {'{chaine}'}, {'{titre}'}, {'{jeu}'} et {'{lien}'} tout seul.</span>
      </fieldset>
      <fieldset>
        <legend>Rapport après le live</legend>
        <label className="check"><input type="checkbox" checked={recap} onChange={(e) => setRecap(e.target.checked)} /> L’envoyer sur Discord</label>
        <label>Lien du salon des rapports{s.recapHint && <span> · actuel : {s.recapHint}</span>}<input className="input" value={recapWebhook} onChange={(e) => setRecapWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" autoComplete="off" /></label>
        <DiscordHowTo />
      </fieldset>
      <div className="row-buttons">
        <button type="submit" className="button button-primary button-sm" disabled={save.busy}>Enregistrer</button>
        <button type="button" className="button button-sm" disabled={testing} onClick={() => tryIt('obs')}>Tester OBS</button>
        {s.announceHint && <button type="button" className="button button-sm" disabled={testing} onClick={() => tryIt('announce')}>Tester l’annonce</button>}
        {s.recapHint && <button type="button" className="button button-sm" disabled={testing} onClick={() => tryIt('recap')}>Tester le salon rapport</button>}
      </div>
      {save.msg && !save.msg.ok && <p className="accent-text-warn small">{save.msg.text}</p>}
      {testMsg && <p className={`small ${testMsg.ok ? 'muted' : 'accent-text-warn'}`}>{testMsg.text}</p>}
    </form>
  )
}
