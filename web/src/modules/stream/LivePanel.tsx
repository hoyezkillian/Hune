import { dec } from '../../core/format'
import { useState, type FormEvent } from 'react'
import { Chart } from '../../components/Chart'
import { DiscordHowTo, Help, HowTo } from '../../components/Help'
import { Card, Sparkline, StatusDot } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, launchObs, send, useLive } from '../../core/api'
import type { LiveOverview, LiveReport, LiveSettings, TwitchCategory } from '../../core/types'
import { ChatCard } from './Chat'
import { twitchRedirect } from './twitchRedirect'
import { useCategories } from './useCategories'
import { useGuess } from './useGuess'

const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`)
const since = (iso: string) => duration(Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)))
const pctOf = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0)


/** Mode Live : préparer, lancer, suivre, puis relire le rapport. */
export function LivePanel() {
  const { data, reload } = useLive()
  const [settings, setSettings] = useState(false)
  if (!data) return null
  return (
    <>
      <Card
        anchor="live"
        title={data.active ? 'Mode Live · en direct' : 'Mode Live'}
        className="mt live-panel"
        action={isLive && <button type="button" className="button button-sm" data-opens="live-setup" onClick={() => setSettings((s) => !s)}>{settings ? 'Fermer' : 'Réglages'}</button>}
      >
        {settings && <div data-anchor="live-setup"><LiveSettingsForm s={data.settings} onSaved={() => { setSettings(false); reload() }} /></div>}
        {data.discordError && <p className="accent-text-warn small">Discord : {data.discordError}</p>}
        {data.active ? <LiveNow live={data} /> : <Prepare live={data} onChange={reload} />}
      </Card>
      <ChatCard />
      {data.reports.length > 0 && <Reports reports={data.reports} />}
    </>
  )
}

function Prepare({ live, onChange }: { live: LiveOverview; onChange: () => void }) {
  const [unchecked, setUnchecked] = useState<Record<string, boolean>>({})
  const [title, setTitle] = useState(live.twitch.title)
  const [category, setCategory] = useState<TwitchCategory | null>(null)
  const [query, setQuery] = useState('')
  const found = useCategories(category ? '' : query) ?? []
  const [wantObs, setWantObs] = useState(true)
  const startObs = wantObs && live.obs.connected // OBS peut arriver après l'ouverture de la page
  const close = useAction(onChange)
  const go = useAction(onChange)
  const save = useAction()
  const [savedTitle, setSavedTitle] = useState(live.twitch.title)
  // Un nouveau titre qui parle d'un autre jeu : la catégorie est proposée, jamais changée toute seule ici.
  const guess = useGuess(live.twitch.connected && !category && !query && title.trim() !== savedTitle.trim() ? { text: title, from: 'title' } : null)
  const login = useAction()
  const obs = useAction(onChange)
  const [obsText, setObsText] = useState('')

  const selected = live.heavy.filter((h) => (unchecked[h.name] === undefined ? h.checked : !unchecked[h.name]))
  const isChecked = (name: string, def: boolean) => (unchecked[name] === undefined ? def : !unchecked[name])
  const toggle = (name: string, def: boolean) => setUnchecked((u) => ({ ...u, [name]: isChecked(name, def) }))

  function launch(e: FormEvent) {
    e.preventDefault()
    go.run(async () => {
      const r = await send<{ warnings: string[] }>('POST', '/api/live/start', {
        title: title !== live.twitch.title ? title : '', gameId: category?.id ?? '', startObs,
      })
      if (r.warnings.length) throw new Error(r.warnings.join(' · '))
    }, startObs ? 'C’est parti : le stream démarre dans OBS.' : 'Titre et catégorie envoyés à Twitch.')
  }

  // Enregistrer : titre et catégorie envoyés à Twitch tout de suite, sans lancer le live.
  const changed = live.twitch.connected && title.trim() !== '' && (title.trim() !== savedTitle.trim() || category !== null)
  function saveChannel() {
    save.run(async () => {
      await send('POST', '/api/live/channel', { title: title.trim() !== savedTitle.trim() ? title : '', gameId: category?.id ?? '' })
      setSavedTitle(title)
      if (category) { setCategory(null); setQuery('') }
      setTimeout(onChange, 1500) // le temps que Hune relise la chaîne sur Twitch
    }, category ? `Enregistré sur Twitch : ${title.trim()} · ${category.name}.` : 'Titre enregistré sur Twitch.')
  }

  async function connectTwitch() {
    await login.run(async () => {
      const r = await send<{ url: string }>('POST', '/api/twitch/auth/start')
      location.href = r.url
    })
  }

  return (
    <div className="live-prepare">
      <ul className="items live-checks">
        {live.checks.map((c) => <li key={c.text} className={`accent-${c.level}`}><StatusDot status={c.level} label={c.text} /></li>)}
      </ul>
      {isLive && !live.obs.connected && (
        <div className="live-obs">
          <button type="button" className="button button-sm" disabled={obs.busy} onClick={() => obs.run(async () => setObsText(await launchObs()))}>{obs.busy ? 'Ouverture…' : 'Lancer OBS'}</button>
          <span className="muted small">{obsText || 'Il reste caché près de l’horloge : tu fais tout d’ici.'}</span>
          {obs.msg && !obs.msg.ok && <p className="accent-text-warn small">{obs.msg.text}</p>}
        </div>
      )}

      {live.heavy.length > 0 && (
        <section className="live-block">
          <h3>À fermer avant le live</h3>
          <ul className="heavy">
            {live.heavy.map((h) => (
              <li key={h.name}>
                <label className="check">
                  <input type="checkbox" checked={isChecked(h.name, h.checked)} onChange={() => toggle(h.name, h.checked)} />
                  <b>{h.name.replace(/\.exe$/i, '')}</b>
                  <span className="muted small">{h.count > 1 ? `${h.count} fenêtres · ` : ''}processeur {h.cpuPercent.toFixed(0)} % · mémoire {Math.round(h.ramMb)} Mo</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="row-buttons">
            <button type="button" className="button button-sm" disabled={!selected.length || close.busy || !isLive}
              onClick={() => close.run(async () => { const r = await send<{ closed: number }>('POST', '/api/live/close', { names: selected.map((h) => h.name) }); return r }, 'Programmes fermés.')}>
              Fermer la sélection ({selected.length})
            </button>
            <span className="muted small">Enregistre ton travail avant.</span>
          </div>
          {close.msg && <p className={`small ${close.msg.ok ? 'muted' : 'accent-text-warn'}`}>{close.msg.text}</p>}
        </section>
      )}

      <form className="live-block live-form" onSubmit={launch}>
        <h3>Titre et catégorie</h3>
        {!live.twitch.connected ? (
          <div className="live-connect">
            <p className="small">Connecte ton compte : tu changeras le titre et le jeu d’ici, sans ouvrir Twitch.</p>
            <button type="button" className="button button-primary button-sm" disabled={login.busy || !isLive} onClick={connectTwitch}>Se connecter avec Twitch</button>
            {login.msg && !login.msg.ok && <p className="accent-text-warn small">{login.msg.text}</p>}
            <HowTo title="« localhost a refusé la connexion » ?">
              <p>Il manque une adresse dans ton application Twitch. Ouvre-la sur <a href="https://dev.twitch.tv/console/apps" target="_blank" rel="noopener noreferrer">dev.twitch.tv</a>, clique sur <b>Gérer</b>, ajoute cette URL de redirection et enregistre.</p>
              <div className="row-buttons">
                <code className="mono small copyable">{twitchRedirect()}</code>
                <button type="button" className="button button-sm" onClick={() => navigator.clipboard?.writeText(twitchRedirect())}>Copier</button>
              </div>
            </HowTo>
          </div>
        ) : (
          <>
            <label>Titre du live<input className="input" value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} /></label>
            <label>Catégorie
              <input className="input" value={category ? category.name : query} onChange={(e) => { setCategory(null); setQuery(e.target.value) }} placeholder={live.twitch.game ? `${live.twitch.game} (actuelle) : tape pour changer` : 'Chercher un jeu…'} />
            </label>
            {guess && guess.name !== live.twitch.game && <p className="muted small">D’après ton titre : <button type="button" className="button button-sm" onClick={() => setCategory(guess)}>Mettre {guess.name}</button></p>}
            {!category && query.trim().length >= 2 && found.length > 0 && (
              <ul className="cat-list">
                {found.map((c) => (
                  <li key={c.id}><button type="button" className="rowbtn" onClick={() => { setCategory(c) }}>{c.boxArtUrl && <img src={c.boxArtUrl} alt="" referrerPolicy="no-referrer" />}{c.name}</button></li>
                ))}
              </ul>
            )}
          </>
        )}
        {live.obs.connected && <label className="check"><input type="checkbox" checked={startObs} onChange={(e) => setWantObs(e.target.checked)} /> Lancer le stream dans OBS</label>}
        <div className="live-actions">
          <button type="submit" className="button button-primary live-go" disabled={go.busy || !isLive || (!startObs && !live.twitch.connected)}>
            <span className="status-dot" aria-hidden />Lancer le live
          </button>
          {live.twitch.connected && (
            <button type="button" className="button live-save" disabled={save.busy || !isLive || !changed} onClick={saveChannel}
              title="Envoie le titre et la catégorie à Twitch sans lancer le live">
              {save.busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          )}
        </div>
        {save.msg && <p className={`small ${save.msg.ok ? 'muted' : 'accent-text-warn'}`}>{save.msg.text}</p>}
        {!isLive && <p className="muted small">Démo : ce bouton marche dans l’application.</p>}
        {go.msg && <p className={`small ${go.msg.ok ? 'muted' : 'accent-text-warn'}`}>{go.msg.text}</p>}
      </form>
    </div>
  )
}

function LiveNow({ live }: { live: LiveOverview }) {
  const n = live.now
  const st = live.obs.stats
  const stop = useAction()
  const recent = live.recent ?? []
  const dropped = st ? pctOf(st.droppedFrames, st.totalFrames) : 0
  return (
    <div className="live-now">
      <p className="live-title"><span className="status-dot" aria-hidden /><b>{live.title || 'En direct'}</b> <span className="muted">· {live.game} · depuis {live.start ? since(live.start) : '—'}</span></p>
      <div className="live-tiles">
        <div><span className="stat-label">Spectateurs</span><b>{n?.viewers ?? 0}</b><Sparkline values={recent.map((x) => x.viewers)} max={Math.max(10, ...recent.map((x) => x.viewers))} height={28} /></div>
        <div><span className="stat-label">Processeur</span><b>{Math.round(n?.cpu ?? 0)} %</b><Sparkline values={recent.map((x) => x.cpu)} height={28} /></div>
        {st && <div><span className="stat-label">Images perdues <Help term="droppedFrames" /></span><b className={dropped >= 1 ? 'accent-text-warn' : ''}>{dec(dropped)} %</b><span className="muted small">{st.droppedFrames} / {st.totalFrames}</span></div>}
        {st && <div><span className="stat-label">OBS</span><b>{Math.round(st.fps)} FPS</b><span className="muted small">{n?.kbps ? `${Math.round(n.kbps)} kb/s` : ''}{st.reconnecting ? ' · reconnexion…' : ''}</span></div>}
        {n?.gameFps != null && <div><span className="stat-label">{n.game ?? 'Jeu'}</span><b>{Math.round(n.gameFps)} FPS</b>{n.gpuTemp != null && <span className="muted small">carte graphique {Math.round(n.gpuTemp)} °C</span>}</div>}
      </div>
      {live.source === 'obs' && isLive && (
        <div className="row-buttons">
          <button type="button" className="button button-sm" disabled={stop.busy} onClick={() => stop.run(() => send('POST', '/api/live/stop'))}>Arrêter le stream</button>
          <span className="muted small">Le rapport arrive dès la fin du live.</span>
        </div>
      )}
      {stop.msg && !stop.msg.ok && <p className="accent-text-warn small">{stop.msg.text}</p>}
    </div>
  )
}

function Reports({ reports }: { reports: LiveReport[] }) {
  const [last, ...older] = reports
  const when = (iso: string) => new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const s = last.samples ?? []
  return (
    <Card title="Rapport du dernier live" className="mt" action={<span className="muted mono">{when(last.start)}</span>}>
      <p className="live-title"><b>{last.title || 'Live'}</b> <span className="muted">· {last.game} · {duration(last.minutes)}</span></p>
      <p className={`notice small accent-${last.level}`}><StatusDot status={last.level} label={last.verdict} /></p>
      <div className="live-tiles">
        <div><span className="stat-label">Record</span><b>{last.peakViewers}</b><span className="muted small">{last.avgViewers} en moyenne</span></div>
        {last.hasObs && <div><span className="stat-label">Images perdues <Help term="droppedFrames" /></span><b>{dec(last.droppedPct)} %</b><span className="muted small">{last.droppedPct < 1 ? 'invisible pour le public' : 'le live a pu saccader'}</span></div>}
        <div><span className="stat-label">Processeur</span><b>{Math.round(last.cpuAvg)} %</b><span className="muted small">max {Math.round(last.cpuMax)} %</span></div>
        {last.gameFpsAvg != null && <div><span className="stat-label">Jeu</span><b>{Math.round(last.gameFpsAvg)} FPS</b>{last.gpuTempMax != null && <span className="muted small">carte graphique {Math.round(last.gpuTempMax)} °C max</span>}</div>}
      </div>
      {s.length > 2 && (
        <div className="mt">
          <Chart series={[{ label: 'spectateurs', values: s.map((x) => x.viewers) }]} max={Math.max(10, last.peakViewers)} format={(v) => `${Math.round(v)}`} intervalSeconds={60} height={120}
            timeLabel={(i) => (i === 0 ? 'début' : `à ${duration(Math.round((new Date(s[Math.min(i, s.length - 1)].t).getTime() - new Date(last.start).getTime()) / 60_000))}`)} />
        </div>
      )}
      {last.moments.length > 0 && (
        <ul className="items moments">
          {last.moments.map((m) => (
            <li key={m.kind + m.at} className={`accent-${m.level}`}>
              <div className="item-top"><span><span className="muted small">{duration(m.offsetMinutes)}</span> {m.text}</span><span className="muted small">{m.viewers} spectateurs</span></div>
            </li>
          ))}
        </ul>
      )}
      {older.length > 0 && (
        <details className="mt">
          <summary className="muted small">Lives précédents ({older.length})</summary>
          <ul className="items">
            {older.map((r) => (
              <li key={r.id} className={`accent-${r.level}`}>
                <div className="item-top"><span><b>{r.title || 'Live'}</b> <span className="muted small">· {when(r.start)} · {duration(r.minutes)}</span></span><span className="muted small">pic {r.peakViewers}{r.hasObs ? ` · ${dec(r.droppedPct)} % perdues` : ''}</span></div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  )
}

function LiveSettingsForm({ s, onSaved }: { s: LiveSettings; onSaved: () => void }) {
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
