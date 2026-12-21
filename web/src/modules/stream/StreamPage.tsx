import { useState } from 'react'
import { AgentError, DemoBadge } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Boxes, Card, PageHero, Stat } from '../../components/ui'
import { isLive, useTwitch } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { TwitchClip, TwitchVideo } from '../../core/types'
import { streamArt } from './art'
import { IdeasCard } from './IdeasCard'
import { LivePanel } from './LivePanel'
import { PlanningCard } from './PlanningCard'
import { TwitchSetup } from './TwitchSetup'

const hours = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')}` : `${Math.round(s / 60)} min`)
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

function Thumb({ src, label }: { src: string; label: string }) {
  return src ? <img className="thumb" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="thumb thumb-empty" aria-hidden>{label}</span>
}

function MediaList({ items, kind }: { items: (TwitchVideo | TwitchClip)[]; kind: 'vod' | 'clip' }) {
  if (items.length === 0) return <p className="empty muted">{kind === 'vod' ? 'Aucune rediffusion : active « Enregistrer les anciennes diffusions » dans les paramètres de ta chaîne.' : 'Aucun clip ces 30 derniers jours.'}</p>
  return (
    <ul className="media">
      {items.map((v) => (
        <li key={v.id}>
          <a href={v.url} target="_blank" rel="noopener noreferrer">
            <Thumb src={v.thumbnailUrl} label={kind === 'vod' ? '▶ VOD' : '✂ clip'} />
            <span className="media-text">
              <b>{v.title}</b>
              <span className="muted small">
                {date(v.createdAt)} · {'durationSeconds' in v ? hours(v.durationSeconds) : `${Math.round(v.duration)} s · par ${v.creatorName}`} · {v.viewCount} vues
              </span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export function StreamPage() {
  const { data: tw, error, reload } = useTwitch()
  const [showSettings, setShowSettings] = useState(false)

  if (!tw) {
    return (
      <>
        <AsciiBackdrop art={streamArt} />
        <PageHero path="stream" title="HUNE Studio" />
        <AgentError error={error} />
        {!error && <p className="empty">Connexion à l’agent…</p>}
      </>
    )
  }

  const live = tw.live
  return (
    <>
      <AsciiBackdrop art={streamArt} speed={live ? 1.6 : 1} />
      <PageHero
        path={`stream/${tw.channel || 'twitch'}`}
        title="HUNE Studio"
        intro="Ta chaîne Twitch : stats, planning des lives, idées, et le Mode Live pour lancer ton stream en un clic."
        lede={tw.user ? tw.user.displayName : undefined}
        aside={
          <>
            {live ? <span className="pill"><span className="status-dot" aria-hidden />en direct · {live.viewerCount}</span> : tw.configured && <span className="pill">hors ligne</span>}
            {!isLive && <DemoBadge />}
            {isLive && tw.configured && <button type="button" className="button button-sm" onClick={() => setShowSettings((s) => !s)}>Réglages</button>}
          </>
        }
      />
      <AgentError error={error} />
      {tw.error && <p className="notice accent-text-warn small">Twitch : {tw.error}</p>}

      {(!tw.configured || showSettings) && (
        <div className="mb">
          <TwitchSetup channel={tw.channel} clientHint={tw.clientHint} compact={tw.configured} onSaved={() => { setShowSettings(false); setTimeout(reload, 2500) }} />
        </div>
      )}

      <Boxes>
        <Stat label="Lives · 30 j" value={tw.stats.streams30d} sub={`${tw.stats.hours30d} h de live`} />
        <Stat label="Vues des VOD · 30 j" value={tw.stats.views30d} sub={`${tw.vods.length} rediffusions en ligne`} />
        <Stat label="Viewers moyens" value={tw.stats.avgViewers30d || '—'} sub="lives suivis par l’agent" />
        <Stat label="Pic de viewers" value={tw.stats.peakViewers30d || '—'} sub="sur 30 jours" />
      </Boxes>

      {tw.authError && <p className="notice accent-text-warn small mt">Connexion du compte Twitch : {tw.authError}</p>}
      {(tw.configured || !isLive) && <LivePanel />}

      <Card
        title={live ? 'En direct' : 'Chaîne'}
        action={tw.user && <a href={`https://www.twitch.tv/${tw.user.login}`} target="_blank" rel="noopener noreferrer">twitch.tv/{tw.user.login} ↗</a>}
      >
        {live ? (
          <div className="live-row">
            <Thumb src={live.thumbnailUrl} label="● live" />
            <div>
              <p className="live-title"><span className="status-dot" aria-hidden /><b>{live.title}</b></p>
              <p className="muted small">{live.gameName} · {live.viewerCount} spectateurs · lancé {timeAgo(live.startedAt)}</p>
            </div>
          </div>
        ) : tw.info ? (
          <div>
            <p className="live-title"><b>{tw.info.title}</b></p>
            <p className="muted small">Dernier jeu : {tw.info.gameName || '—'}{tw.info.tags.length > 0 && ` · ${tw.info.tags.join(' · ')}`}</p>
            {tw.user?.description && <p className="small">{tw.user.description}</p>}
          </div>
        ) : <p className="muted">{tw.configured ? 'Lecture de la chaîne…' : 'Branche ta chaîne pour voir son état.'}</p>}
      </Card>

      <div className="grid-2 mt">
        <PlanningCard plans={tw.plans} schedule={tw.schedule} onChange={reload} />
        <IdeasCard ideas={tw.ideas} onChange={reload} />
      </div>

      <div className="grid-2 mt">
        <Card title="Rediffusions" flush action={<a className="button button-sm" href="#/editor">Découper dans Editor</a>}>
          <MediaList items={tw.vods.slice(0, 8)} kind="vod" />
        </Card>
        <Card title="Clips les plus vus · 30 j" flush>
          <MediaList items={tw.clips} kind="clip" />
        </Card>
      </div>

      <Card title="Historique des sessions" className="mt" flush action={<span className="mono muted">suivi toutes les 2 min</span>}>
        {tw.sessions.length === 0 ? <p className="empty muted">L’agent note chaque live pendant qu’il tourne (audience moyenne et pic). Laisse-le ouvert pendant ton prochain stream.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Titre</th><th>Jeu</th><th>Durée</th><th>Moyenne</th><th>Pic</th></tr></thead>
              <tbody>
                {tw.sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="muted">{date(s.startedAt)}</td>
                    <td>{s.title}</td>
                    <td className="muted">{s.gameName}</td>
                    <td className="muted">{hours((new Date(s.lastSeen).getTime() - new Date(s.startedAt).getTime()) / 1000)}</td>
                    <td>{s.avgViewers}</td>
                    <td>{s.peakViewers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
