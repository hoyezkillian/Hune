// Les blocs que la personne remplit elle-même : horloge, pense-bête et liens.
// Tout reste dans le navigateur (localStorage), à part du rangement de la page : « Par défaut »
// et « Annuler » n'effacent donc jamais une note ni un lien.
import { useEffect, useState, type FormEvent } from 'react'
import { IconClose } from '../../components/icons'
import { Card } from '../../components/ui'
import { useBlock } from './blockContext'
import { LINKS_KEY, LINKS_MAX, NOTE_KEY, NOTE_MAX, parseLinks, siteAddress, siteName, type SiteLink } from './siteLinks'

export function ClockWidget() {
  const block = useBlock()
  const seconds = block.shows('seconds')
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), seconds ? 1000 : 10_000)
    return () => clearInterval(id)
  }, [seconds])
  return (
    <Card title="Horloge">
      <div className="big-clock">
        <time dateTime={now.toISOString()}>{now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })}</time>
        {block.shows('date') && <span className="muted cap">{now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>}
      </div>
    </Card>
  )
}

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** L'Assistant vient d'écrire ici : relire. */
function useRefresh(cb: () => void) {
  useEffect(() => {
    window.addEventListener('hune:own', cb)
    return () => window.removeEventListener('hune:own', cb)
  })
}

export function NoteWidget() {
  const [text, setText] = useState(() => read(NOTE_KEY) ?? '')
  useRefresh(() => setText(read(NOTE_KEY) ?? ''))
  const [kept, setKept] = useState(true)
  return (
    <Card title="Pense-bête" anchor="note" className="note-card">
      <textarea className="input" aria-label="Ta note" maxLength={NOTE_MAX} placeholder="Une idée, une course, un truc à ne pas oublier…" value={text} onChange={(e) => { setText(e.target.value); setKept(write(NOTE_KEY, e.target.value)) }} />
      {!kept && <p className="accent-text-warn small">Cette note ne peut pas être gardée : copie-la ailleurs.</p>}
    </Card>
  )
}

export function LinksWidget() {
  const block = useBlock()
  const [links, setLinks] = useState<SiteLink[]>(() => parseLinks(read(LINKS_KEY)))
  useRefresh(() => setLinks(parseLinks(read(LINKS_KEY))))
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [wrong, setWrong] = useState(false)
  const open = editing || links.length === 0
  const save = (next: SiteLink[]) => { setLinks(next); write(LINKS_KEY, JSON.stringify(next)) }
  const add = (e: FormEvent) => {
    e.preventDefault()
    const url = siteAddress(address)
    setWrong(!url)
    if (!url) return
    save([...links.filter((l) => l.url !== url), { name: name.trim() || siteName(url), url }])
    setName('')
    setAddress('')
    setEditing(true)
  }
  return (
    <Card title="Mes liens" anchor="links" action={links.length > 0 && <button type="button" className="linkbtn" onClick={() => setEditing(!editing)}>{editing ? 'Terminé' : 'Modifier'}</button>}>
      {links.length > 0 && (
        <ul className="site-links">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer">
                <span className="site-letter" aria-hidden>{l.name.slice(0, 1).toUpperCase()}</span>
                <span><b>{l.name}</b>{block.shows('address') && <span className="muted small">{siteName(l.url)}</span>}</span>
              </a>
              {editing && <button type="button" className="icon-button" aria-label={`Retirer ${l.name}`} title="Retirer" onClick={() => save(links.filter((x) => x !== l))}><IconClose /></button>}
            </li>
          ))}
        </ul>
      )}
      {open && links.length < LINKS_MAX && (
        <form className="site-form" onSubmit={add}>
          <input className="input" aria-label="Adresse du site" placeholder="youtube.com" value={address} onChange={(e) => { setAddress(e.target.value); setWrong(false) }} autoComplete="off" spellCheck={false} />
          <input className="input" aria-label="Nom du lien (facultatif)" placeholder="Nom (facultatif)" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <button type="submit" className="button button-sm" disabled={!address.trim()}>Ajouter</button>
          {wrong && <p className="accent-text-warn small" role="alert">Cette adresse ne marche pas. Essaie par exemple youtube.com.</p>}
        </form>
      )}
    </Card>
  )
}
