import { useState, type ReactNode } from 'react'
import { AgentError } from '../../components/AgentStatus'
import { AsciiBackdrop } from '../../components/AsciiBackdrop'
import { Card, PageHero } from '../../components/ui'
import { useTidy } from '../../core/api'
import { tidyArt } from './art'
import { ExtensionCard } from './ExtensionCard'
import { PairingCard } from './PairingCard'
import { StashCard } from './StashCard'
import { appKey, appNote, buildRequest, count, isPicked, requestSize, tabKey, tabNote, type Picks } from './tidy'
import { TidyReportBox } from './TidyReportBox'
import { useTidyUp } from './useTidyUp'

interface Row { key: string; label: string; note: string; picked: boolean }

/** Une colonne à cocher : les applis, ou les onglets d'un navigateur. */
function Column({ title, rows, empty, disabled, onToggle }: { title: string; rows: Row[]; empty: ReactNode; disabled: boolean; onToggle: (keys: string[], on: boolean) => void }) {
  const all = rows.length > 0 && rows.every((r) => r.picked)
  return (
    <section className="tidy-column">
      <header>
        <h3>{title}</h3>
        {rows.length > 1 && <button type="button" className="button button-sm" disabled={disabled} onClick={() => onToggle(rows.map((r) => r.key), !all)}>{all ? 'Tout décocher' : 'Tout cocher'}</button>}
      </header>
      {rows.length === 0 ? <p className="muted pad-x">{empty}</p> : (
        <ul className="care-list">
          {rows.map((r) => (
            <li key={r.key}>
              <label className="care-row">
                <input type="checkbox" checked={r.picked} disabled={disabled} onChange={(e) => onToggle([r.key], e.target.checked)} />
                <span className="care-name"><span title={r.label}>{r.label}</span><span className="muted small">{r.note}</span></span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Hune est-il ouvert dans un onglet, et pas dans sa propre fenêtre ? */
const inBrowserTab = () => window.matchMedia('(display-mode: browser)').matches

export function TidyPage() {
  const { data, error, reload } = useTidy()
  const [picks, setPicks] = useState<Picks>({})
  const { busy, done, run } = useTidyUp(() => { setPicks({}); reload() })
  const toggle = (keys: string[], on: boolean) => setPicks((p) => ({ ...p, ...Object.fromEntries(keys.map((k) => [k, on])) }))

  const request = data && buildRequest(data, picks)
  const size = request ? requestSize(request) : { apps: 0, tabs: 0 }
  const what = count(size.apps, size.tabs)
  const unsupported = data?.browsers.filter((b) => !b.supported) ?? []
  const missing = data?.browsers.filter((b) => b.supported && !b.connected) ?? []

  return (
    <>
      <AsciiBackdrop art={tidyArt} />
      <PageHero title="Tout ranger" intro="Trop de fenêtres, trop d’onglets ? Un clic, et ton écran respire. Tout se rouvre quand tu veux." />
      <AgentError error={error} />
      {!data && !error && <p className="empty">Chargement…</p>}
      {data && !data.available && <p className="notice">« Tout ranger » ferme et rouvre des applis sur un PC Windows. Cette machine n’en est pas un.</p>}
      {data?.available && (
        <>
          <PairingCard pairing={data.pairing} reload={reload} />
          <Card title="Ce qui est ouvert" anchor="tidy-now" flush>
            {data.live && <p className="notice accent-warning tidy-live">Tu es en live : Hune n’a rien coché. Ne ferme rien que tes spectateurs voient.</p>}
            <div className="tidy-columns">
              <Column title="Applis" disabled={busy} onToggle={toggle} empty="Aucune appli ne traîne."
                rows={data.apps.map((a) => ({ key: appKey(a), label: a.label, note: appNote(a), picked: isPicked(picks, appKey(a), a.selected) }))} />
              {data.tabs.map((g) => (
                <Column key={g.client} title={`Onglets de ${g.label}`} disabled={busy} onToggle={toggle} empty="Aucun onglet à ranger."
                  rows={g.tabs.map((t) => ({ key: tabKey(g.client, t), label: t.title, note: tabNote(t), picked: isPicked(picks, tabKey(g.client, t), t.selected) }))} />
              ))}
              {data.tabs.length === 0 && (
                <Column title="Onglets" disabled rows={[]} onToggle={toggle}
                  empty={missing.length ? `Hune ne touche pas à ${missing[0].label} pour l’instant. Ajoute son extension juste en dessous.` : 'Aucun navigateur relié n’est ouvert.'} />
              )}
            </div>
            {unsupported.length > 0 && <p className="muted small pad-x">{unsupported.map((b) => b.label).join(', ')} : Hune ne sait pas encore ranger ses onglets, il le laisse ouvert.</p>}
            <div className="care-bar tidy-bar">
              <button type="button" className="button button-primary button-lg" disabled={busy || !what || !request} onClick={() => request && run(request)}>
                {busy ? 'Rangement…' : what ? `Ranger ${what}` : 'Rien de coché'}
              </button>
              <p className="muted small">
                Hune ferme comme si tu cliquais sur la croix : un travail non enregistré te sera demandé. Une appli se rouvre, mais pas le document qui était dedans.
                {size.tabs > 0 && inBrowserTab() && ' La page de Hune, elle, reste ouverte.'}
              </p>
            </div>
            {done && <div className="pad"><TidyReportBox done={done} /></div>}
          </Card>
          <StashCard stashes={data.stashes} reload={reload} />
          <ExtensionCard browsers={data.browsers} />
        </>
      )}
    </>
  )
}
