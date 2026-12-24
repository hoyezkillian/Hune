// Recherche Ctrl+K : on tape ce qu'on veut faire, Hune y emmène.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { IconArchive, IconBolt, IconBroom, IconGamepad, IconGear, IconGrid, IconScissors, IconSearch, IconServer, IconShield, IconSliders, IconSun, IconTwitch } from '../../components/icons'
import { useTheme } from '../../components/theme'
import { useAction } from '../../components/useAction'
import { isLive, runBackup, useGaming, useHome } from '../../core/api'
import { goTo, selectGame } from '../../core/goto'
import { setPrefs, usePrefs } from '../../core/prefs'
import { actionCommands, pages, staticCommands, suggestedIds, type Command, type IconName } from './commands'
import { search } from './match'
import { onOpenSearch } from './openSearch'

const icons: Record<IconName, ReactNode> = {
  grid: <IconGrid />, shield: <IconShield />, server: <IconServer />, broom: <IconBroom />, twitch: <IconTwitch />, gamepad: <IconGamepad />,
  scissors: <IconScissors />, gear: <IconGear />, sliders: <IconSliders />, theme: <IconSun />, archive: <IconArchive />, bolt: <IconBolt />,
}

/** Une ligne de résultat : une commande du catalogue, un jeu ou une sauvegarde de l'utilisateur */
interface Entry extends Command {
  discreet?: boolean
  run?: () => void | Promise<unknown>
}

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
  const [theme, toggleTheme] = useTheme()
  const prefs = usePrefs()
  const games = useGaming(0).data?.library ?? []
  const jobs = useHome(0).data?.backups ?? []
  const act = useAction()

  const actions = {
    theme: toggleTheme,
    text: () => setPrefs({ text: prefs.text === 'large' ? 'normal' : 'large' }),
    'text-small': () => setPrefs({ text: prefs.text === 'small' ? 'normal' : 'small' }),
    menu: () => setPrefs({ menu: !prefs.menu }),
    motion: () => setPrefs({ motion: !prefs.motion }),
    ascii: () => setPrefs({ ascii: !prefs.ascii }),
    hints: () => setPrefs({ menuHints: !prefs.menuHints }),
  }
  const entries: Entry[] = [
    ...staticCommands,
    ...actionCommands({ dark: theme === 'dark', text: prefs.text, menu: prefs.menu, motion: prefs.motion, ascii: prefs.ascii, hints: prefs.menuHints }),
    ...(isLive ? jobs : []).map((j): Entry => ({
      id: `backup-${j.id}`, title: `Lancer la sauvegarde « ${j.name} »`, sub: 'Tout de suite', words: 'sauvegarder copie backup demarrer', icon: 'archive',
      route: 'home', anchors: ['backups'], discreet: true, run: () => runBackup(j.id),
    })),
    ...games.map((g): Entry => ({
      id: `game-${g.appId}`, title: g.name, sub: 'Jeu Steam', words: '', icon: 'gamepad',
      route: 'gaming', anchors: ['game'], run: () => selectGame(g.appId),
    })),
  ]

  const typing = query.trim() !== ''
  const found = search(query, entries)
  const suggested = suggestedIds.flatMap((id) => entries.find((e) => e.id === id) ?? [])
  // Rien trouvé (ou rien tapé) : on propose de quoi repartir plutôt qu'une liste vide.
  const groups: { title: string; items: Entry[] }[] = found.length
    ? [{ title: 'Résultats', items: found }]
    : [{ title: 'Souvent utile', items: suggested }, { title: 'Pages', items: pages }]
  const flat = groups.flatMap((g) => g.items)
  const current = flat[Math.min(active, flat.length - 1)]
  const optionId = (e: Entry) => `${listId}-${e.id}`

  useEffect(() => {
    document.getElementById(`${listId}-${current.id}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, current.id])

  async function choose(e: Entry) {
    if (act.busy) return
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
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      choose(current)
    }
  }

  return (
    <div className="search-box">
      <div className="search-field">
        <IconSearch />
        <input
          type="text" role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={optionId(current)} aria-autocomplete="list"
          aria-label="Que veux-tu faire ?" placeholder="Que veux-tu faire ? Ex. : mon PC rame" autoComplete="off" spellCheck={false} maxLength={120}
          value={query} onChange={(e) => { setQuery(e.target.value); setActive(0) }} onKeyDown={onKeyDown}
        />
        <button type="button" className="search-close" onClick={close}>Fermer</button>
      </div>
      <p className={typing && !found.length ? 'search-none' : 'sr-only'} role="status">
        {!typing ? '' : found.length ? `${found.length} résultat${found.length > 1 ? 's' : ''}` : 'Rien trouvé avec ces mots. Essaie plus simple, ou choisis ci-dessous.'}
      </p>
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
      <p className="search-help" aria-hidden><span><kbd>↑</kbd> <kbd>↓</kbd> choisir</span><span><kbd>Entrée</kbd> ouvrir</span><span><kbd>Échap</kbd> fermer</span></p>
    </div>
  )
}
