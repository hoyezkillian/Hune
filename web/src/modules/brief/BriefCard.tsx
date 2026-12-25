import { useState, type FormEvent } from 'react'
import { DiscordHowTo, Help } from '../../components/Help'
import { Markdown } from '../../components/Markdown'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, send, useBrief } from '../../core/api'
import { useBlock } from '../overview/blockContext'
import type { Brief, BriefSettings } from '../../core/types'

const moduleName = { security: 'Sécurité', home: 'PC', stream: 'Stream', gaming: 'Jeux' } as const

/** Le brief du matin, en tête de l'accueil. */
export function BriefCard() {
  const { data, reload } = useBrief()
  const [showList, setShowList] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const make = useAction(reload)
  if (!data) return null
  const { brief, settings } = data
  const at = brief ? new Date(brief.generatedAt).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

  return (
    <Card
      title="Brief du matin"
      anchor="brief"
      className="brief mb"
      action={
        <>
          {brief && <span className="muted mono">{at}</span>}
          {isLive && <button type="button" className="button button-sm" disabled={make.busy || data.busy} onClick={() => make.run(() => send('POST', '/api/brief', { discord: false }))}>{make.busy ? 'Préparation…' : 'Actualiser'}</button>}
          {isLive && <button type="button" className="button button-sm" data-opens="brief-setup" onClick={() => setShowSettings((s) => !s)}>Réglages</button>}
        </>
      }
    >
      {showSettings && <BriefSettingsForm s={settings} onSaved={() => { setShowSettings(false); reload() }} />}
      {make.msg && !make.msg.ok && <p className="notice accent-text-warn small">{make.msg.text}</p>}
      {!brief ? (
        <p className="empty muted">Ton premier résumé arrive à {settings.hour} h. Pressé ? Clique sur « Actualiser ».</p>
      ) : (
        <BriefBody brief={brief} showList={showList} setShowList={setShowList} aiReady={settings.aiReady} />
      )}
    </Card>
  )
}

function BriefBody({ brief, showList, setShowList, aiReady }: { brief: Brief; showList: boolean; setShowList: (f: (v: boolean) => boolean) => void; aiReady: boolean }) {
  const details = useBlock().shows('details')
  const list = (
    <ul className="items brief-items">
      {brief.items.map((i) => (
        <li key={i.module + i.text} className={`accent-${i.level}`}>
          <a href={i.href}><span className="muted small">{moduleName[i.module]}</span> {i.text}</a>
        </li>
      ))}
    </ul>
  )
  return (
    <>
      <p className="brief-hello">{brief.greeting}. <b>{brief.headline}</b></p>
      {!details ? (
        <>
          <button type="button" className="linklike small" onClick={() => setShowList((v) => !v)} aria-expanded={showList}>{showList ? 'Masquer le détail' : 'Voir le détail'}</button>
          {showList && list}
        </>
      ) : brief.aiText ? (
        <>
          <div className="brief-ai"><Markdown text={brief.aiText} /></div>
          <button type="button" className="linklike small" onClick={() => setShowList((v) => !v)} aria-expanded={showList}>{showList ? 'Masquer le détail' : 'Voir le détail'}</button>
          {showList && list}
        </>
      ) : list}
      {details && brief.aiError && <p className="muted small">L’IA n’a pas répondu, voici la version simple. ({brief.aiError})</p>}
      {details && !aiReady && !brief.aiText && <p className="muted small">Envie d’un vrai texte ? Installe <a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">Ollama</a>, une IA gratuite. <Help term="localAi" /></p>}
      {details && brief.model && <p className="muted small">écrit par {brief.model}</p>}
    </>
  )
}

function BriefSettingsForm({ s, onSaved }: { s: BriefSettings; onSaved: () => void }) {
  const [hour, setHour] = useState(s.hour)
  const [discord, setDiscord] = useState(s.discord)
  const [webhook, setWebhook] = useState('')
  const save = useAction(onSaved)
  const test = useAction()

  function submit(e: FormEvent) {
    e.preventDefault()
    save.run(() => send('PUT', '/api/brief/settings', { hour, discord, ...(webhook.trim() ? { webhook: webhook.trim() } : {}) }))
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
