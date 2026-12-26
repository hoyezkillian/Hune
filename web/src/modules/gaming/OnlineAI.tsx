import { HowTo } from '../../components/Help'
import type { AiKind, ClaudeCodeStatus } from '../../core/types'
import { onlineAIs, isOnlineAI, recipient, type OnlineAI } from './aiPrivacy'

/** Choix d'une IA en ligne, avec les étapes pour obtenir sa clé. */
export function OnlineAIChoice({ kind, choices, onPick }: { kind: OnlineAI; choices: OnlineAI[]; onPick: (k: OnlineAI) => void }) {
  const ai = onlineAIs[kind]
  return (
    <>
      {choices.length > 1 && (
        <div className="segmented" role="group" aria-label="IA en ligne">
          {choices.map((k) => (
            <button key={k} type="button" className={kind === k ? 'is-active' : ''} aria-pressed={kind === k} onClick={() => onPick(k)}>{onlineAIs[k].name}</button>
          ))}
        </div>
      )}
      <p className="muted small">{kind === 'openrouter' && <><b>OpenRouter</b> · </>}{ai.pitch}</p>
      <p className="muted small">Ton PC a une bonne carte graphique ? Choisis plutôt « Automatique » : gratuite, sans clé et sans limite.</p>
      {kind === 'openrouter' && (
        <HowTo title="Où trouver ma clé ?">
          <ol>
            <li>Ouvre <a href={ai.keyUrl} target="_blank" rel="noopener noreferrer">{ai.keySite}</a> et crée un compte.</li>
            <li>Crée une nouvelle clé et nomme-la <b>Hune</b>.</li>
            <li>Copie-la tout de suite : elle ne s’affiche qu’une fois.</li>
          </ol>
        </HowTo>
      )}
    </>
  )
}

/** Le Claude Code de ce PC : visible seulement si on l'a activé soi-même (HUNE_CLAUDE_CODE=1). */
export function MyClaude({ st }: { st: ClaudeCodeStatus }) {
  if (!st.installed) return <p className="small">Claude Code n’est pas installé sur ce PC. <a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noopener noreferrer">Voir comment l’installer</a></p>
  if (!st.loggedIn) return <p className="small">Dernière étape : ouvre Claude Code, tape <b>/login</b> et connecte-toi.</p>
  return (
    <p className="small">
      {st.auth === 'claude.ai'
        ? 'Claude est prêt, sans clé. Chaque demande compte dans les limites de ton abonnement.'
        : 'Claude est prêt, mais pas avec ton abonnement : les demandes peuvent être facturées.'}
    </p>
  )
}

/** Toujours visible : ce qui part, et chez qui. À tenir à jour avec TutorialPrompt, le brief et la recherche Ctrl+K (agent). */
export function AIPrivacy({ kind, baseUrl }: { kind: AiKind; baseUrl: string }) {
  if (kind === 'off') return null
  const to = recipient(kind, baseUrl)
  if (!to) return <p className="muted small">Rien ne part sur Internet : l’IA tourne sur ton PC.</p>
  return (
    <div className="ai-privacy small">
      <p><b>Ce qui est envoyé à {to}</b></p>
      <ul>
        <li>Quand tu demandes un tuto : ta question, le jeu, ton temps de jeu, tes notes et objectifs sur ce jeu, et les sources cochées.</li>
        <li>Chaque matin, pour le brief : ton pseudo ou le nom du PC, l’état du PC, des sauvegardes et de la sécurité, tes lives et tes parties.</li>
        <li>Dans la recherche Ctrl+K, seulement si tu choisis « Demander à l’IA » : la phrase tapée et la liste de ce que Hune sait faire, la même pour tous.</li>
        <li>Dans l’Assistant, après ton accord : les questions auxquelles Hune ne sait pas répondre seul, les réponses de l’IA, et cette même liste.</li>
      </ul>
      <p className="muted">Jamais tes fichiers, tes mots de passe, une adresse IP ou les messages du vérificateur d’arnaque.</p>
      {isOnlineAI(kind) && <p className="muted">{onlineAIs[kind].data}</p>}
      {kind === 'claude-code' && <p className="muted">Ton réglage de confidentialité se trouve dans ton compte Claude.</p>}
    </div>
  )
}
