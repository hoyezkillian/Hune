import { useEffect, useState, type ReactNode } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { cleanComputer, emptyRecycleBin, openRecycleBin, startCareScan } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { CareCleanResult, CareItem, CareOverview } from '../../core/types'
import { extraCopies, formatSize, isLastCopy, selected, wasted } from './selection'

function report(r: CareCleanResult) {
  const parts: string[] = []
  if (r.freedBytes > 0) parts.push(`${formatSize(r.freedBytes)} libérés.`)
  if (r.trashedCount > 0) parts.push(`${r.trashedCount} élément${r.trashedCount > 1 ? 's' : ''} dans la corbeille (${formatSize(r.trashedBytes)}).`)
  if (r.skipped > 0) parts.push(`${r.skipped} fichier${r.skipped > 1 ? 's' : ''} laissé${r.skipped > 1 ? 's' : ''} en place, car encore utilisé${r.skipped > 1 ? 's' : ''} ou modifié${r.skipped > 1 ? 's' : ''} depuis.`)
  return parts.join(' ') || 'Il n’y avait rien à supprimer.'
}

/** Une catégorie repliable, avec sa taille à droite */
function Section({ title, hint, bytes, children }: { title: string; hint: string; bytes: number; children: ReactNode }) {
  return (
    <details className="care-section">
      <summary><span><b>{title}</b><span className="muted small">{hint}</span></span><b className="care-size">{formatSize(bytes)}</b></summary>
      {children}
    </details>
  )
}

/** « Nettoyer mon PC » : on cherche, l'utilisateur coche, puis on supprime. Rien n'est supprimé avant. */
export function CleanCard({ data, reload }: { data: CareOverview | null; reload: () => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [temp, setTemp] = useState(true)
  const [confirm, setConfirm] = useState<'clean' | 'bin' | null>(null)
  const [done, setDone] = useState('')
  const { busy, msg, run } = useAction(reload)
  const scan = data?.scan
  const running = scan?.state === 'running'

  // pendant la recherche, on suit l'avancement de près
  useEffect(() => {
    if (!running) return
    const id = setInterval(reload, 1000)
    return () => clearInterval(id)
  }, [running, reload])

  const toggle = (ids: string[], on: boolean) => {
    setConfirm(null)
    setPicked((p) => {
      const next = new Set(p)
      for (const id of ids) if (on) next.add(id); else next.delete(id)
      return next
    })
  }

  const search = () => {
    setPicked(new Set())
    setTemp(true)
    setConfirm(null)
    setDone('')
    run(startCareScan)
  }

  const row = (f: CareItem, note: string, locked = false) => (
    <li key={f.id}>
      <label className="care-row">
        <input type="checkbox" checked={picked.has(f.id)} disabled={locked || busy} onChange={(e) => toggle([f.id], e.target.checked)} />
        <span className="care-name"><span title={f.name}>{f.name}</span><span className="muted small" title={f.folder}>{note}</span></span>
        <span className="small care-size">{formatSize(f.bytes)}</span>
      </label>
    </li>
  )

  if (!data || !scan) return <Card title="Nettoyer mon PC" anchor="clean"><p className="empty muted">Un instant…</p></Card>

  const sel = selected(scan, picked)
  const withTemp = temp && scan.temp.files > 0
  const total = sel.bytes + (withTemp ? scan.temp.bytes : 0)
  const nothing = scan.temp.files === 0 && scan.downloads.length === 0 && scan.duplicates.length === 0
  const extra = extraCopies(scan.duplicates)

  const clean = async () => {
    setConfirm(null)
    await run(async () => {
      setDone(report(await cleanComputer({ temp: withTemp, ids: sel.ids })))
      setPicked(new Set())
    })
  }

  return (
    <Card title="Nettoyer mon PC" anchor="clean" flush>
      <div className="care-ask">
        <p>
          {running ? `${scan.step}…` : scan.state === 'idle' ? 'Récupère la place prise pour rien. Hune cherche, toi tu choisis quoi supprimer.' :
            nothing ? 'Rien à nettoyer : ton PC est propre.' : 'Coche ce que tu veux supprimer.'}
          {running && <span className="muted small care-wait">Ça peut prendre quelques minutes si tu as beaucoup de fichiers.</span>}
        </p>
        <button type="button" className={`button ${scan.state === 'done' ? 'button-sm' : 'button-primary'}`} data-press={scan.state === 'idle' ? 'clean' : undefined} disabled={busy || running} onClick={search}>
          {running ? 'Recherche…' : scan.state === 'done' ? 'Chercher à nouveau' : 'Chercher'}
        </button>
      </div>

      {scan.state === 'done' && !nothing && (
        <>
          {scan.temp.files > 0 && (
            <label className="care-row care-section care-temp">
              <input type="checkbox" checked={temp} disabled={busy} onChange={(e) => { setConfirm(null); setTemp(e.target.checked) }} />
              <span className="care-name"><b>Fichiers temporaires</b><span className="muted small">Des restes laissés par tes programmes. Tu peux les supprimer sans risque.</span></span>
              <b className="care-size">{formatSize(scan.temp.bytes)}</b>
            </label>
          )}
          {scan.downloads.length > 0 && (
            <Section title="Vieux téléchargements" hint="Pas touchés depuis plus de 2 mois." bytes={scan.downloads.reduce((s, f) => s + f.bytes, 0)}>
              <ul className="care-list">
                {scan.downloads.map((f) => row(f, `${f.dir ? 'Dossier · ' : f.installer ? 'Programme d’installation, facile à retélécharger · ' : ''}${timeAgo(f.date)}`))}
              </ul>
              {scan.moreDownloads > 0 && <p className="muted small pad-x">Et {scan.moreDownloads} autres, plus petits.</p>}
            </Section>
          )}
          {scan.duplicates.length > 0 && (
            <Section title="Fichiers en double" hint="Exactement le même fichier, à plusieurs endroits." bytes={scan.duplicates.reduce((s, g) => s + wasted(g), 0)}>
              <div className="care-tools">
                <button type="button" className="button button-sm" disabled={busy} onClick={() => { toggle(scan.duplicates.flatMap((g) => g.files.map((f) => f.id)), false); toggle(extra, true) }}>Cocher les copies en trop</button>
                <span className="muted small">Hune garde toujours au moins un exemplaire.</span>
              </div>
              {scan.duplicates.map((g) => (
                <ul key={g.id} className="care-list care-group">
                  {g.files.map((f) => row(f, f.folder, isLastCopy(g, f.id, picked)))}
                </ul>
              ))}
              {scan.moreDuplicates > 0 && <p className="muted small pad-x">Et {scan.moreDuplicates} autres, plus petits.</p>}
            </Section>
          )}
          <div className="care-bar">
            {confirm === 'clean' ? (
              <div className="care-confirm" role="alert">
                <span>
                  {withTemp && 'Les fichiers temporaires sont supprimés pour de bon. '}
                  {sel.ids.length > 0 && `${sel.ids.length} élément${sel.ids.length > 1 ? 's vont' : ' va'} dans la corbeille : tu pourras changer d’avis.`}
                </span>
                <button type="button" className="button button-primary button-sm" disabled={busy} onClick={clean}>Oui, supprimer</button>
                <button type="button" className="button button-sm" onClick={() => setConfirm(null)}>Annuler</button>
              </div>
            ) : (
              <button type="button" className="button button-primary" disabled={busy || (!withTemp && sel.ids.length === 0)} onClick={() => setConfirm('clean')}>
                {busy ? 'Nettoyage…' : `Supprimer la sélection (${formatSize(total)})`}
              </button>
            )}
          </div>
        </>
      )}

      {done && <p className="pad" role="status">{done}</p>}
      {msg && !msg.ok && <p className="small pad accent-text-warn" role="status">{msg.text}</p>}

      {data.bin.supported && data.bin.count > 0 && (
        <div className="care-bin" data-anchor="bin">
          {confirm === 'bin' ? (
            <div className="care-confirm" role="alert">
              <span>Tout ce qui est dans la corbeille sera perdu pour de bon.</span>
              <button type="button" className="button button-primary button-sm" disabled={busy} onClick={() => { setConfirm(null); run(async () => { await emptyRecycleBin(); setDone('Corbeille vidée.') }) }}>Oui, vider</button>
              <button type="button" className="button button-sm" onClick={() => setConfirm(null)}>Annuler</button>
            </div>
          ) : (
            <>
              <span><b>Corbeille</b><span className="muted small">Elle prend {formatSize(data.bin.bytes)}. La place est libérée quand tu la vides.</span></span>
              <div className="row-buttons">
                <button type="button" className="button button-sm" disabled={busy} onClick={() => run(async () => { await openRecycleBin(); setDone('La corbeille est ouverte. Pour récupérer un fichier : clic droit dessus, puis « Restaurer ».') })}>Ouvrir la corbeille</button>
                <button type="button" className="button button-sm" disabled={busy} onClick={() => setConfirm('bin')}>Vider la corbeille</button>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  )
}
