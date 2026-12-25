// Recherche Ctrl+K : on tape ce qu'on veut faire. Hune le fait (asks.ts, runAsk.ts), après un ok
// s'il faut fermer ou supprimer quelque chose, ou emmène au bon endroit (commands.ts).
import { mark } from '../../core/format'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { IconSearch } from '../../components/icons'
import { useAction } from '../../components/useAction'
import { askAi } from '../../core/api'
import { setVideoLink } from '../tools/link'
import { goTo } from '../../core/goto'
import { choices, toPicks, type Pick } from './aiAsk'
import { AskPanel } from './AskPanel'
import type { Ask } from './asks'
import { grasp, speaksOfApps } from './english'
import { pages, suggestedIds } from './commands'
import { search, tokenize } from './match'
import { onOpenSearch } from './openSearch'
import { askEntry, fromPicks, icons, useAbilities, useCommandActions, type Entry } from './useAbilities'

const examples: Entry[] = ['Prépare mon live', 'Mon PC rame', 'Range tout', 'Compresse une vidéo pour Discord', 'Ouvre YouTube', 'Vide la corbeille'].map((title, i) =>
  ({ id: `example-${i}`, title: `« ${title} »`, sub: 'Exemple de demande', words: '', icon: 'bolt', example: title }))

export function SearchDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => onOpenSearch(() => setOpen(true)), [])
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault() // sinon le navigateur ouvre sa propre recherche
      setOpen((o) => !o)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // <dialog> natif : focus gardé dedans, Échap pour fermer, focus rendu à la fermeture.
  useEffect(() => {
    if (open) ref.current?.showModal()
    else ref.current?.close()
  }, [open])

  return (
    <dialog ref={ref} className="search" aria-label="Rechercher dans Hune" onClose={() => setOpen(false)}
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      {open && <SearchBody close={() => { ref.current?.close(); setOpen(false) }} />}
    </dialog>
  )
}

function SearchBody({ close }: { close: () => void }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const act = useAction()
  const [chosen, setChosen] = useState<Ask | null>(null)
  // Réponse de l'IA, valable seulement pour la phrase envoyée
  const [answer, setAnswer] = useState<{ text: string; picks: Pick[] } | null>(null)
  // La liste des applis prend une à trois secondes à Windows : seulement si on parle d'ouvrir ou de fermer.
  const [appsWanted, setAppsWanted] = useState(false)
  const { entries, context, apps, ai } = useAbilities(query, appsWanted)
  const actions = useCommandActions()

  const typing = query.trim() !== ''
  const { asks, note } = grasp(query, context)
  const replaced = new Set(asks.flatMap((a) => a.replaces ?? []))
  const found = search(query, entries).filter((e) => !replaced.has(e.id))
  const waiting = appsWanted && !apps.data && !apps.failed && context.modes?.available === true && speaksOfApps(query) && !asks.length

  // L'IA ne sert que si Hune n'a pas compris, et seulement quand on la choisit.
  const answered = answer?.text === query.trim() ? answer : null
  const aiEntry: Entry[] = ai.ready && !asks.length && !answered && tokenize(query).length >= 2
    ? [{ id: 'ask-ai', title: act.busy ? 'L’IA cherche…' : 'Demander à l’IA', sub: ai.to ? `Ta phrase est envoyée à ${ai.to}` : 'Ta phrase reste sur ton PC', words: '', icon: 'help', toAi: true }] : []
  const fromAi = fromPicks(answered?.picks ?? [], entries, context)
  const suggested = suggestedIds.flatMap((id) => entries.find((e) => e.id === id) ?? [])
  // Rien trouvé (ou rien tapé) : on propose de quoi repartir plutôt qu'une liste vide.
  const shown = new Set([...asks, ...fromAi].map((e) => e.id))
  const understood = asks.length + fromAi.length > 0
  const places = found.filter((e) => !shown.has(e.id)).slice(0, understood ? 4 : undefined)
  const groups: { title: string; items: Entry[] }[] = (understood || found.length
    ? [{ title: 'Hune peut le faire', items: asks.map(askEntry) }, { title: 'L’IA te propose', items: fromAi }, { title: understood ? 'Ou aller voir' : 'Résultats', items: places }, { title: 'Pas ce que tu cherches ?', items: aiEntry }]
    : typing
      ? [{ title: 'Hune n’a pas compris', items: aiEntry }, { title: 'Souvent utile', items: suggested }, { title: 'Pages', items: pages }]
      : [{ title: 'Tu peux demander', items: examples }, { title: 'Souvent utile', items: suggested }, { title: 'Pages', items: pages }]
  ).filter((g) => g.items.length)
  const flat = groups.flatMap((g) => g.items)
  const current = flat[Math.min(active, flat.length - 1)]
  const optionId = (e: Entry) => `${listId}-${e.id}`

  useEffect(() => {
    document.getElementById(`${listId}-${current.id}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, current.id])

  function type(text: string) {
    setQuery(text)
    setActive(0)
    act.clear()
    if (speaksOfApps(text)) setAppsWanted(true)
  }

  async function choose(e: Entry) {
    if (act.busy) return
    if (e.example) return type(e.example)
    if (e.toAi) {
      const text = query.trim()
      await act.run(async () => setAnswer({ text, picks: toPicks(await askAi(text.slice(0, 200), choices)) }))
      setActive(0)
      return
    }
    if (e.ask) {
      const { job } = e.ask
      if (job.kind !== 'show') return setChosen(e.ask)
      close()
      if (job.link) setVideoLink(job.link)
      return goTo(job.route, job.anchors, job.press)
    }
    if (e.run && !(await act.run(async () => e.run?.()))) return // l'erreur s'affiche sous la liste
    close()
    if (e.action) actions[e.action]()
    if (e.route) goTo(e.route, e.anchors)
  }

  function onKeyDown(e: KeyboardEvent) {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (move) {
      e.preventDefault()
      setActive((flat.indexOf(current) + move + flat.length) % flat.length)
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat) {
      e.preventDefault()
      choose(current)
    }
  }

  if (chosen) return <AskPanel ask={chosen} back={() => setChosen(null)} again={() => { setChosen(null); type('') }} close={close} />

  const count = asks.length + fromAi.length + places.length
  const status = !typing ? '' : waiting ? 'Hune cherche tes applis…' : note ?? (answered && !fromAi.length ? 'L’IA n’a rien trouvé non plus. Essaie avec d’autres mots.'
    : count ? `${count} résultat${mark(count)}` : 'Rien trouvé avec ces mots. Essaie plus simple, ou choisis ci-dessous.')
  return (
    <div className="search-box">
      <div className="search-field">
        <IconSearch />
        <input
          type="text" role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={optionId(current)} aria-autocomplete="list"
          aria-label="Que veux-tu faire ?" placeholder="Demande à Hune : prépare mon live…" autoFocus autoComplete="off" spellCheck={false} maxLength={500}
          value={query} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown}
        />
        <button type="button" className="search-close" onClick={close}>Fermer</button>
      </div>
      <p className={typing && (waiting || note || !count || (answered && !fromAi.length)) ? 'search-none' : 'sr-only'} role="status">{status}</p>
      <div className="search-list" id={listId} role="listbox" aria-label="Résultats">
        {groups.map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <p className="search-group" aria-hidden>{g.title}</p>
            {g.items.map((e) => (
              // Le focus reste dans le champ : les flèches et Entrée font le même travail au clavier.
              <div key={e.id} id={optionId(e)} role="option" aria-selected={e === current} className="search-option"
                onMouseMove={() => e !== current && setActive(flat.indexOf(e))} onMouseDown={(ev) => ev.preventDefault()} onClick={() => choose(e)}>
                <span className="nav-icon">{icons[e.icon]}</span>
                <span className="search-text"><b>{e.title}</b><span>{e.sub}</span></span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {act.msg && !act.msg.ok && <p className="search-none accent-text-warn" role="alert">{act.msg.text}</p>}
      <p className="search-help" aria-hidden><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> valider</span><span><kbd>Échap</kbd> fermer</span></p>
    </div>
  )
}
