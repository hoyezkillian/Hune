import { useState, type FormEvent, type ReactNode } from 'react'
import { Help, HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { saveGamingSettings } from '../../core/api'
import type { AiKind, GamingSettings } from '../../core/types'
import { isFreeAI } from './aiPrivacy'
import { AutoAI } from './AutoAI'
import { AIPrivacy, FreeAIChoice, MyClaude } from './OnlineAI'

const presets: Record<string, { baseUrl: string; model: string }> = {
  lmstudio: { baseUrl: 'http://localhost:1234/v1', model: '' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: '' },
  mistral: { baseUrl: 'https://api.mistral.ai/v1', model: 'mistral-large-latest' },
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

  // « Gratuite » regroupe Mistral et Groq, « Claude » la clé API et Claude Code.
  const tabs: [AiKind, string][] = [['', 'Automatique'], ['mistral', 'Gratuite en ligne'], ['anthropic', 'Claude'], ['openai', 'Autre IA'], ['off', 'Aucune']]
  const tab: AiKind = isFreeAI(ai.kind) ? 'mistral' : ai.kind === 'claude-code' ? 'anthropic' : ai.kind
  // Changer de service vide la clé tapée : elle ne doit pas partir chez un autre.
  const pick = (kind: AiKind) => { if (kind !== ai.kind) setAi({ ...ai, kind, model: kind === s.aiKind ? s.aiModel : '', apiKey: '' }) }

  const save = (e: FormEvent) => {
    e.preventDefault()
    run(() => saveGamingSettings({
      steamId,
      ...(steamKey.trim() ? { steamApiKey: steamKey } : {}),
      ...(ytKey.trim() ? { youtubeApiKey: ytKey } : {}),
      ai: { kind: ai.kind, baseUrl: ai.baseUrl, model: ai.model, ...(ai.apiKey.trim() ? { apiKey: ai.apiKey } : {}) },
    }).then(() => { setSteamKey(''); setYtKey(''); setAi((a) => ({ ...a, apiKey: '' })) }), 'Réglages enregistrés.')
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
              <button key={k} type="button" className={tab === k ? 'is-active' : ''} aria-pressed={tab === k} onClick={() => pick(k)}>{label}</button>
            ))}
          </div>
          {isFreeAI(ai.kind) && <FreeAIChoice kind={ai.kind} onPick={pick} />}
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
            <label>Modèle<input className="input" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder={ai.kind === 'anthropic' ? 'claude-opus-5-5 (par défaut)' : 'llama3.1, gpt-…, mistral-large-latest'} /></label>
          )}
          {(ai.kind === 'anthropic' || ai.kind === 'openai' || isFreeAI(ai.kind)) && (
            <>
              <label>{isFreeAI(ai.kind) ? 'Ta clé' : 'Clé API'} {s.aiKeySet && ai.kind === s.aiKind && <span className="muted">réglée</span>}
                <input className="input" type="password" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} placeholder={isFreeAI(ai.kind) ? 'Colle ta clé ici' : ai.kind === 'anthropic' ? 'console.anthropic.com' : 'vide pour une IA locale'} autoComplete="new-password" />
              </label>
              <p className="muted small">Ta clé reste sur ce PC. Elle ne sert qu’à parler à cette IA.</p>
            </>
          )}
          <AIPrivacy kind={ai.kind} baseUrl={ai.baseUrl} />
        </fieldset>
        <button type="submit" className="button button-primary button-sm" disabled={busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
