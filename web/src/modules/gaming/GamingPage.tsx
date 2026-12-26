import { useMemo, useState } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Markdown } from '../../components/Markdown'
import { Tabs } from '../../components/Tabs'
import { Boxes, Card, PageHero, Stat } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { deleteGamingItem, isLive, useGaming } from '../../core/api'
import { goTo, selectGame, useSelectedGame } from '../../core/goto'
import { mark, timeAgo } from '../../core/format'
import type { Game, Tutorial } from '../../core/types'
import { gamingArt } from './art'
import { hoursOf } from './format'
import { PanelCard } from '../panel/PanelCard'
import { DealsCard } from './DealsCard'
import { GamePanel } from './GamePanel'
import { AISettingsCard } from './AISettingsCard'
import { GamingSettingsCard } from './GamingSettingsCard'
import { useResearchCount } from './research'
import { ResearchPanel } from './ResearchPanel'
import { SessionsCard } from './SessionsCard'
import { TonightCard } from './TonightCard'

export function GamingPage() {
  const { data: gm, error, reload } = useGaming()
  const selectedId = useSelectedGame() // partagé avec la recherche (Ctrl+K)
  const asked = useResearchCount()
  const [filter, setFilter] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [extraTutos, setExtraTutos] = useState<Tutorial[]>([]) // tutos de la démo (pas d'agent pour les garder)
  const [openTuto, setOpenTuto] = useState<string | null>(null)
  const del = useAction(reload)

  const library = useMemo(() => gm?.library ?? [], [gm])
  const filtered = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return f ? library.filter((g) => g.name.toLowerCase().includes(f)) : library
  }, [library, filter])

  if (!gm) {
    return (
      <>
        <AsciiBackdrop art={gamingArt} />
        <PageHero title="HUNE Gaming" />
        <AgentError error={error} />
        {!error && <p className="empty">Chargement…</p>}
      </>
    )
  }

  const game: Game | undefined = library.find((g) => g.appId === selectedId) ?? library[0]
  const recent = library.filter((g) => g.lastPlayed).slice(0, 4)
  const tutorials = [...extraTutos, ...gm.tutorials]
  const persona = gm.steam.profile?.personaName ?? gm.steam.users[0]?.personaName
  const shown = showAll || filter ? filtered : filtered.slice(0, 12)

  // Depuis un autre onglet : ouvrir la fiche du jeu
  const showGame = (appId: number) => {
    selectGame(appId)
    goTo('gaming', ['game'])
  }

  const onTutorial = (t: Tutorial) => {
    if (!isLive) setExtraTutos((x) => [t, ...x])
    else reload()
    setOpenTuto(t.id)
  }

  return (
    <>
      <AsciiBackdrop art={gamingArt} />
      <PageHero
        title="HUNE Gaming"
        intro="Moins de temps à choisir, plus de temps à jouer."
        who={persona}
        aside={isLive && <button type="button" className="button button-sm" data-opens="gaming-setup" onClick={() => setShowSettings((s) => !s)}>Réglages</button>}
      />
      <AgentError error={error} />
      {gm.error && <p className="notice accent-text-warn small">{gm.error}</p>}
      {isLive && gm.updatedAt && !gm.steam.found && gm.steam.source === 'local' && !gm.settings.steamKey && (
        <p className="notice small">Steam est introuvable sur ce PC. Ouvre « Réglages » pour relier ton compte.</p>
      )}
      {showSettings && <div className="stack mb"><GamingSettingsCard s={gm.settings} onSaved={() => { reload(); setTimeout(reload, 2000) }} /><AISettingsCard s={gm.settings} onSaved={reload} /></div>}

      <Tabs
        label="Parties de HUNE Gaming"
        tabs={[
          {
            id: 'tonight', label: 'Ce soir', content: <>
              <div className="grid-tonight">
                {library.length > 0 && <TonightCard library={library} goals={gm.goals} onSelect={showGame} />}
                <DealsCard />
              </div>
            </>,
          },
          {
            id: 'ingame', label: 'En jeu', content: <PanelCard />,
          },
          {
            id: 'games', label: 'Mes jeux et tutos', content: <>
              {recent.length > 0 && (
                <div className="recent-games">
                  {recent.map((g) => (
                    <button key={g.appId} type="button" className={`game-tile ${game?.appId === g.appId ? 'is-active' : ''}`} onClick={() => selectGame(g.appId)}>
                      <img src={g.headerUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                      <span className="game-tile-text"><b>{g.name}</b><span className="muted small">{hoursOf(g.playtimeMinutes)} · {g.lastPlayed ? timeAgo(g.lastPlayed) : '—'}</span></span>
                    </button>
                  ))}
                </div>
              )}

              <div className="grid-gaming mt">
                <Card anchor="library" title="Bibliothèque" flush action={<input className="input input-sm" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer…" aria-label="Filtrer les jeux" />}>
                  {library.length === 0 ? <p className="empty muted">{gm.updatedAt ? 'Aucun jeu trouvé.' : 'Hune cherche tes jeux…'}</p> : (
                    <>
                      <ul className="items game-list">
                        {shown.map((g) => (
                          <li key={g.appId} className={game?.appId === g.appId ? 'is-selected' : ''}>
                            <button type="button" className="item-top rowbtn" onClick={() => selectGame(g.appId)}>
                              <span>{g.name}{!g.installed && <span className="muted small"> · non installé</span>}</span>
                              <span className="muted small">{hoursOf(g.playtimeMinutes)}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      {!filter && filtered.length > 12 && <button type="button" className="linklike small pad" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Réduire' : `Voir les ${filtered.length} jeux`}</button>}
                    </>
                  )}
                </Card>
                {game && (
                  <GamePanel
                    key={game.appId}
                    game={game}
                    goals={gm.goals.filter((g) => g.appId === game.appId)}
                    notes={gm.notes.filter((n) => n.appId === game.appId)}
                    steamKey={gm.settings.steamKey}
                    onChange={reload}
                  />
                )}
              </div>

              {game && <div className="mt"><ResearchPanel key={`${game.appId}-${asked}`} game={game} goals={gm.goals.filter((g) => g.appId === game.appId)} notes={gm.notes.filter((n) => n.appId === game.appId).length} aiReady={gm.settings.aiReady} onTutorial={onTutorial} /></div>}

              <Card anchor="tutorials" title="Tes tutos" className="mt" flush action={<span className="muted small">{gm.settings.aiReady ? 'IA prête' : 'aucune IA branchée'}</span>}>
                {tutorials.length === 0 ? <p className="empty muted">Bloqué dans un jeu ? Demande un tuto, il sera gardé ici.</p> : (
                  <ul className="items">
                    {tutorials.map((t) => {
                      const name = library.find((g) => g.appId === t.appId)?.name
                      return (
                        <li key={t.id}>
                          <button type="button" className="item-top rowbtn" onClick={() => setOpenTuto(openTuto === t.id ? null : t.id)} aria-expanded={openTuto === t.id}>
                            <span><b>{t.question}</b>{name && <span className="muted small"> · {name}</span>}</span>
                            <span className="muted small">{timeAgo(t.createdAt)} · {t.sources.length} source{mark(t.sources.length)}</span>
                          </button>
                          {openTuto === t.id && (
                            <div className="tuto">
                              <Markdown text={t.content} />
                              <div className="row-buttons">
                                <button type="button" className="button button-sm" onClick={() => navigator.clipboard?.writeText(t.content)}>Copier</button>
                                {isLive && <button type="button" className="button button-sm" disabled={del.busy} onClick={() => del.run(() => deleteGamingItem('tutorials', t.id))}>Supprimer</button>}
                                {t.model && <span className="muted small">écrit par {t.model}</span>}
                              </div>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Card>
            </>,
          },
          {
            id: 'sessions', label: 'Mon temps de jeu', content: <>
              <Boxes>
                <Stat label="Jeux" value={gm.stats.games} sub={gm.steam.source === 'api' ? 'bibliothèque Steam complète' : `${gm.stats.installed} installés sur ce PC`} />
                <Stat label="Temps de jeu total" value={`${Math.round(gm.stats.totalHours)} h`} sub={`${gm.stats.playedThisYear} jeux lancés cette année`} />
                <Stat label="Ces 2 semaines" value={`${gm.stats.hours2Weeks} h`} />
                <Stat label="Objectifs" value={`${gm.goals.filter((g) => g.done).length} / ${gm.goals.length}`} sub="atteints" />
              </Boxes>

              <SessionsCard sessions={gm.sessions} current={gm.current} stats={gm.sessionStats} fps={gm.fps} onSelect={showGame} />
            </>,
          },
        ]}
      />
    </>
  )
}
