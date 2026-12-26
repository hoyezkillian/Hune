import { mark } from '../../core/format'
import { useEffect, useState, type FormEvent } from 'react'
import { Card } from '../../components/ui'
import { generateTutorial, searchTutorials } from '../../core/api'
import type { Game, Goal, ResearchSource, SearchResult, Tutorial } from '../../core/types'
import { compact } from './format'
import { takeResearch, waitingResearch } from './research'

const kindLabel = { note: 'ma note', youtube: 'YouTube', guide: 'guide Steam' } as const

/**
 * Recherche de tutos sur un jeu : vidéos YouTube les plus aimées et guides Steam les mieux
 * notés, à cocher. L'IA reçoit en plus, d'office, toutes mes notes et mes objectifs sur ce jeu.
 */
export function ResearchPanel({ game, goals, notes, aiReady, onTutorial }: { game: Game; goals: Goal[]; notes: number; aiReady: boolean; onTutorial: (t: Tutorial) => void }) {
  const [query, setQuery] = useState(() => waitingResearch(game.appId))
  const [res, setRes] = useState<SearchResult | null>(null)
  const [picked, setPicked] = useState<Record<string, ResearchSource>>({})
  const [busy, setBusy] = useState<'search' | 'ai' | null>(query ? 'search' : null)
  const [err, setErr] = useState<string | null>(null)

  const open = goals.filter((g) => !g.done)

  const run = async (q: string) => {
    if (!q) return
    setBusy('search')
    setErr(null)
    try {
      setRes(await searchTutorials(game.appId, game.name, q))
      setPicked({})
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  // Demandée à l'Assistant ou dans Ctrl+K : la recherche part toute seule.
  useEffect(() => {
    const asked = takeResearch(game.appId)
    if (asked) searchTutorials(game.appId, game.name, asked).then(setRes).catch((e: Error) => setErr(e.message)).finally(() => setBusy(null))
  }, [game.appId, game.name])
  const search = (e: FormEvent) => {
    e.preventDefault()
    run(query.trim())
  }
  // Un clic sur un objectif lance la recherche dessus : pas besoin de retaper « battre Malenia ».
  const searchGoal = (title: string) => {
    setQuery(title)
    run(title)
  }

  const generate = async () => {
    setBusy('ai')
    setErr(null)
    try {
      onTutorial(await generateTutorial(game.appId, game.name, query.trim(), Object.values(picked)))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const toggle = (s: ResearchSource) => {
    const k = `${s.kind}:${s.id}`
    setPicked((p) => {
      const n = { ...p }
      if (n[k]) delete n[k]
      else n[k] = s
      return n
    })
  }

  const group = (title: string, items: ResearchSource[], empty: string, link?: string) => (
    <div className="research-group">
      <div className="item-top"><b className="small">{title}</b>{link && <a className="small" href={link} target="_blank" rel="noopener noreferrer">ouvrir la recherche ↗</a>}</div>
      {items.length === 0 ? <p className="muted small">{empty}</p> : (
        <ul className="sources">
          {items.map((s) => {
            const k = `${s.kind}:${s.id}`
            return (
              <li key={k}>
                <label className={picked[k] ? 'is-picked' : ''}>
                  <input type="checkbox" checked={!!picked[k]} onChange={() => toggle(s)} />
                  <span className="source-text">
                    <span><b>{s.title}</b> {s.url && s.url !== '#' && <a href={s.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>↗</a>}</span>
                    <span className="muted small">
                      {kindLabel[s.kind]}{s.author && s.kind !== 'note' && ` · ${s.author}`}
                      {s.score > 0 && ` · ${compact(s.score)} ${s.kind === 'youtube' ? 'j’aime' : 'votes +'}`}
                      {s.views > 0 && ` · ${compact(s.views)} vues`}
                    </span>
                    {s.description && <span className="muted small clamp">{s.description}</span>}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )

  const count = Object.keys(picked).length
  return (
    <Card anchor="research" title={`Bloqué sur ${game.name} ?`}>
      <form className="search-row" onSubmit={search}>
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={game.appId === 1245620 ? 'ex. comment vaincre facilement Malenia' : 'boss, quête, build, succès…'} maxLength={300} aria-label="Recherche" />
        <button type="submit" className="button button-primary button-sm" disabled={busy !== null || !query.trim()}>{busy === 'search' ? 'Recherche…' : 'Chercher'}</button>
      </form>
      {open.length > 0 && (
        <p className="goal-chips small">
          <span className="muted">Tes objectifs :</span>
          {open.map((g) => <button key={g.id} type="button" className="kbd" disabled={busy !== null} onClick={() => searchGoal(g.title)}>{g.title}</button>)}
        </p>
      )}
      {err && <p className="small accent-text-warn" role="status">{err}</p>}
      {res && (
        <>
          {res.warnings.map((w) => <p key={w} className="muted small">{w}</p>)}
          {group('Vidéos YouTube les plus aimées', res.youtube, 'Aucune vidéo ici.', res.links.youtube)}
          {group('Guides Steam les mieux notés', res.guides, 'Aucun guide ici.', res.links.guides)}
          <div className="generate-row">
            <button type="button" className="button button-primary" disabled={busy !== null || !aiReady} onClick={generate}>
              {busy === 'ai' ? 'Ton IA écrit le tuto…' : count > 0 ? `Écris-moi un tuto avec ${count > 1 ? `ces ${count} sources` : 'cette source'}` : 'Écris-moi un tuto'}
            </button>
            <span className="muted small">{aiReady ? `L’IA tient compte de tes ${notes} note${mark(notes)} et ${goals.length} objectif${mark(goals.length)}.` : 'Il faut d’abord une IA : ouvre « Réglages » en haut de la page.'}</span>
          </div>
        </>
      )}
    </Card>
  )
}
