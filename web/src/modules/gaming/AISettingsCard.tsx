import { useState, type FormEvent, type ReactNode } from 'react'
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
 * Choisir l'IA de Hune : dans Réglages, dans HUNE Gaming et au premier lancement. La clé part dans
 * l'agent (gaming.json) et ne revient jamais : la page sait seulement si elle est réglée.
 */
export function AISettingsCard({ s, onSaved }: { s: GamingSettings; onSaved: () => void }) {
  const [ai, setAi] = useState({ kind: s.aiKind, baseUrl: s.aiBaseUrl, model: s.aiModel, apiKey: '' })
  const { busy, msg, run, clear } = useAction(onSaved)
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
    clear()
    const changed = ai.kind !== s.aiKind || ai.baseUrl !== s.aiBaseUrl || ai.model !== s.aiModel || ai.apiKey.trim() !== ''
    const hasKey = ai.apiKey.trim() !== '' || (s.aiKeySet && ai.kind === s.aiKind)
    // Sans clé, on garde l'IA d'avant : passer à une autre effacerait une clé qui marche encore.
    const keyMissing = !hasKey && (isOnlineAI(ai.kind) || ai.kind === 'anthropic')
    if (keyMissing) return void trial.run(() => Promise.reject(new Error('Colle ta clé pour changer d’IA. En attendant, rien ne change.')))
    const saved = await run(() => saveGamingSettings({
      ai: { kind: ai.kind, baseUrl: ai.baseUrl, model: ai.model, ...(ai.apiKey.trim() ? { apiKey: ai.apiKey } : {}) },
    }).then(() => setAi((a) => ({ ...a, apiKey: '' }))), 'Réglages enregistrés.')
    if (saved && changed && ai.kind !== '' && ai.kind !== 'off' && (hasKey || ai.kind === 'openai' || ai.kind === 'claude-code')) await tryAI()
  }

  return (
    <Card anchor="ai" title="Ton IA">
      <form className="stack-form settings-grid" onSubmit={save}>
        <p className="small">Elle discute avec toi dans l’Assistant, écrit tes tutos et ton brief du matin. Tout le reste de Hune marche sans elle.</p>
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
        <button type="submit" className="button button-primary button-sm" disabled={busy || trial.busy}>Enregistrer</button>
        {msg && <p className={`small ${msg.ok ? 'muted' : 'accent-text-warn'}`} role="status">{msg.text}</p>}
      </form>
    </Card>
  )
}
