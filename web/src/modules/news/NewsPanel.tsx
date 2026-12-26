// Panneau « Nouveautés », ouvert par le numéro de version de la barre du haut (HuneState.tsx) :
// la mise à jour à installer s'il y en a une, puis ce qu'ont apporté les dernières versions.
import { useEffect, useRef, useState } from 'react'
import { IconClose, IconDownload } from '../../components/icons'
import { isLive, isTrial } from '../../core/api'
import type { UpdateInfo } from '../../core/types'
import { inLanguage, markNewsSeen, news, onOpenNews } from './news'
import './news.css'

const RELEASES = 'https://github.com/hoyezkillian/hune/releases'
// Midi : le jour reste le même dans tous les fuseaux horaires.
const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

interface Props {
  info: UpdateInfo | null
  /** version dont les nouveautés sont lues dès que le panneau s'ouvre */
  newest: string
  checking: boolean
  onCheck: () => void
  updating: { busy: boolean; error: string }
  onUpdate: () => void
}

export function NewsPanel(props: Props) {
  const { newest } = props
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => onOpenNews(() => setOpen(true)), [])
  // <dialog> natif : focus gardé dedans, Échap pour fermer, focus rendu à la fermeture.
  useEffect(() => {
    if (open) ref.current?.showModal()
    else ref.current?.close()
  }, [open])
  useEffect(() => { if (open) markNewsSeen(newest) }, [open, newest])
  return (
    <dialog ref={ref} className="news" aria-labelledby="news-title" onClose={() => setOpen(false)}
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      {open && <NewsBody {...props} close={() => setOpen(false)} />}
    </dialog>
  )
}

function NewsBody({ info, checking, onCheck, updating, onUpdate, close }: Props & { close: () => void }) {
  const next = isLive && info?.available ? info : null
  return (
    <div className="news-box">
      <header>
        <h2 id="news-title">Nouveautés de Hune</h2>
        <button type="button" className="icon-button" onClick={close} aria-label="Fermer"><IconClose /></button>
      </header>
      <div className="news-scroll">
        {next ? (
          <section className="news-next">
            <h3>Hune {next.latest} est disponible</h3>
            {inLanguage(next.news).length > 0
              ? <NewsLines lines={inLanguage(next.news)} />
              : <p className="muted small">Le détail de cette version est <a href={next.notesUrl} target="_blank" rel="noopener noreferrer">sur GitHub</a>.</p>}
            <button type="button" className="button button-primary" onClick={onUpdate} disabled={updating.busy}>
              <IconDownload /><span>{updating.busy ? 'Installation…' : 'Mettre à jour'}</span>
            </button>
            <p className="muted small" role="status">{updating.error || (updating.busy ? 'Téléchargement puis redémarrage : la page se recharge toute seule.' : 'Hune redémarre tout seul. Tes réglages ne changent pas.')}</p>
          </section>
        ) : (
          <div className="news-state">
            <p role="status">{stateText(info, checking)}</p>
            {isLive && info?.supported && <button type="button" className="button button-sm" onClick={onCheck} disabled={checking}>Vérifier</button>}
          </div>
        )}
        {news.map((n, i) => (
          <details key={n.version} open={i === 0 && !next}>
            <summary>
              <b>{n.version}</b>
              {info?.current === n.version && <span className="news-mine">Ta version</span>}
              <span className="muted small">{day(n.date)}</span>
            </summary>
            <NewsLines lines={inLanguage(n)} />
          </details>
        ))}
        <a className="news-all" href={RELEASES} target="_blank" rel="noopener noreferrer">Toutes les versions sur GitHub</a>
      </div>
    </div>
  )
}

const NewsLines = ({ lines }: { lines: string[] }) => <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>

function stateText(info: UpdateInfo | null, checking: boolean) {
  if (!isLive) return 'Tu regardes la démo. Dans l’application, les mises à jour s’installent d’ici.'
  if (isTrial) return 'Version d’essai : voici ce que la prochaine version apporte.'
  if (checking) return 'Hune cherche une nouvelle version…'
  if (!info) return 'Lecture de la version…'
  if (!info.supported) return 'Cette installation ne se met pas à jour depuis Hune.'
  if (info.error) return 'Impossible de vérifier pour l’instant. Regarde ta connexion, puis réessaie.'
  return 'Hune est à jour.'
}
