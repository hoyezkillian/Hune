import { useState, type FormEvent, type ReactNode } from 'react'
import { Help, HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { saveGamingSettings, testAI } from '../../core/api'
import type { AiKind, GamingSettings } from '../../core/types'
import { choicesFor, isOnlineAI } from './aiPrivacy'
import { AutoAI } from './AutoAI'
import { AIPrivacy, OnlineAIChoice, MyClaude } from './OnlineAI'

const presets: Record<string, { baseUrl: string; model: string }> = {
  lmstudio: { baseUrl: 'http://localhost:1234/v1', model: '' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: '' },
}

/**
 * Réglages de HUNE Gaming. Les clés partent dans l'agent (gaming.json) et ne reviennent
 * jamais : la page sait seulement si elles sont réglées.
 */
export function GamingSettingsCard({ s, onSaved }: { s: GamingSettings; onSaved: () => void }) {
  const [steamKey, setSteamKey] = useState('')
  const [steamId, setSteamId] = useState(s.steamId)
  const [ytKey, setYtKey] = useState('')
  const [ai, setAi] = useState({ kind: s.aiKind, baseUrl: s.aiBaseUrl, model: s.aiModel, apiKey: '' })
  const { busy, msg, run } = useAction(onSaved)
  const trial = useAction()
  const tryAI = () => trial.run(testAI, 'Ton IA répond, tout est prêt.')

  // « En ligne » : OpenRouter, ou l'ancienne IA d'une clé déjà enregistrée, « Claude » la clé API et Claude Code.
  const tabs: [AiKind, string][] = [['', 'Automatique'], ['openrouter', 'En ligne'], ['anthropic', 'Claude'], ['openai', 'Autre IA'], ['off', 'Aucune']]
  const tab: AiKind = isOnlineAI(ai.kind) ? 'openrouter' : ai.kind === 'claude-code' ? 'anthropic' : ai.kind
  // Changer de service vide la clé tapée : elle ne doit pas partir chez un autre.
  const pick = (kind: AiKind) => { if (kind !== ai.kind) setAi({ ...ai, kind, model: kind === s.aiKind ? s.aiModel : '', apiKey: '' }) }

  // L'IA a changé ? On l'essaie tout de suite : une clé refusée se voit ici, pas plus tard dans l'assistant.
  const save = async (e: FormEvent) => {
    e.preventDefault()
    trial.clear()
    const changed = ai.kind !== s.aiKind || ai.baseUrl !== s.aiBaseUrl || ai.model !== s.aiModel || ai.apiKey.trim() !== ''
    const hasKey = ai.apiKey.trim() !== '' || (s.aiKeySet && ai.kind === s.aiKind)
    // Sans clé, on garde l'IA d'avant : passer à une autre effacerait une clé qui marche encore.
    const keyMissing = !hasKey && (isOnlineAI(ai.kind) || ai.kind === 'anthropic')
    const saved = await run(() => saveGamingSettings({
      steamId,
      ...(steamKey.trim() ? { steamApiKey: steamKey } : {}),
      ...(ytKey.trim() ? { youtubeApiKey: ytKey } : {}),
      ...(keyMissing ? {} : { ai: { kind: ai.kind, baseUrl: ai.baseUrl, model: ai.model, ...(ai.apiKey.trim() ? { apiKey: ai.apiKey } : {}) } }),
    }).then(() => { setSteamKey(''); setYtKey(''); setAi((a) => ({ ...a, apiKey: '' })) }), 'Réglages enregistrés.')
    if (saved && keyMissing) return void trial.run(() => Promise.reject(new Error('Colle ta clé pour changer d’IA. En attendant, rien ne change.')))
    if (saved && changed && ai.kind !== '' && ai.kind !== 'off' && (hasKey || ai.kind === 'openai' || ai.kind === 'claude-code')) await tryAI()
  }
  const remove = (field: 'steamApiKey' | 'youtubeApiKey') => run(() => saveGamingSettings({ [field]: '' }), 'Clé retirée.')

  return (
    <Card anchor="gaming-setup" title="Réglages Gaming">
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
        <fieldset>
          <legend>Ton IA</legend>
          <div className="segmented" role="group" aria-label="Type d’IA">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" className={tab === k ? 'is-active' : ''} aria-pressed={tab === k} onClick={() => { if (tab !== k) pick(k) }}>{label}</button>
            ))}
          </div>
          {isOnlineAI(ai.kind) && <OnlineAIChoice kind={ai.kind} choices={choicesFor(s.aiKind, s.aiKeySet)} onPick={pick} />}
          {tab === 'anthropic' && s.claudeCode.allowed && (
            <div className="segmented" role="group" aria-label="Accès à Claude">
              {([['claude-code', 'Mon abonnement'], ['anthropic', 'Clé API']] as [AiKind, string][]).map(([k, label]) => (
                <button key={k} type="button" className={ai.kind === k ? 'is-active' : ''} aria-pressed={ai.kind === k} onClick={() => pick(k)}>{label}</button>
              ))}
            </div>
          )}
          {ai.kind === 'claude-code' && <MyClaude st={s.claudeCode} />}
          {ai.kind === '' && <AutoAI initial={s.ollama} />}
          {ai.kind === 'off' && <p className="muted small">Sans IA, pas de tutos, et le brief du matin reste une simple liste.</p>}
          {ai.kind === 'openai' && (
            <>
              <p className="muted small">
                Remplir pour :{' '}
                {Object.entries(presets).map(([name, p]) => <button key={name} type="button" className="linklike" onClick={() => setAi({ ...ai, ...p })}>{name}</button>).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, ' · ', el] : [el]), [])}
              </p>
              <label>Adresse<input className="input" value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} placeholder="http://localhost:11434/v1" /></label>
            </>
          )}
          {(ai.kind === 'anthropic' || ai.kind === 'openai') && (
            <label>Modèle<input className="input" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder={ai.kind === 'anthropic' ? 'claude-opus-5-5 (par défaut)' : 'llama3.1, gpt-…'} /></label>
          )}
          {(ai.kind === 'anthropic' || ai.kind === 'openai' || isOnlineAI(ai.kind)) && (
            <>
              <label>{isOnlineAI(ai.kind) ? 'Ta clé' : 'Clé API'} {s.aiKeySet && ai.kind === s.aiKind && <span className="muted">réglée</span>}
                <input className="input" type="password" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} placeholder={s.aiKeySet && ai.kind === s.aiKind ? '•••••••• (laisser vide pour garder)' : isOnlineAI(ai.kind) ? 'Colle ta clé ici' : ai.kind === 'anthropic' ? 'console.anthropic.com' : 'vide pour une IA locale'} autoComplete="new-password" />
              </label>
              <p className="muted small">Ta clé reste sur ce PC. Elle ne sert qu’à parler à cette IA.</p>
            </>
          )}
          {trial.busy && <p className="muted small" role="status">J’essaie ton IA…</p>}
          {trial.msg && <p className={`small ${trial.msg.ok ? '' : 'accent-text-warn'}`} role="status">{trial.msg.text}</p>}
          {s.aiReady && ai.kind === s.aiKind && ai.kind !== '' && ai.kind !== 'off' && !ai.apiKey && !trial.busy && (
            <button type="button" className="button button-sm" onClick={tryAI}>Essayer mon IA</button>
          )}
          <AIPrivacy kind={ai.kind} baseUrl={ai.baseUrl} />
        </fieldset>
        <button type="submit" className="button button-primary button-sm" disabled={busy || trial.busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
