// Recherche Ctrl+K : on tape ce qu'on veut faire. Hune le fait (asks.ts, runAsk.ts), après un ok
// s'il faut fermer ou supprimer quelque chose, ou emmène au bon endroit (commands.ts).
import { mark } from '../../core/format'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { IconArchive, IconBolt, IconBroom, IconGamepad, IconGear, IconGrid, IconHelp, IconScissors, IconSearch, IconServer, IconShield, IconSliders, IconSun, IconTwitch, IconWrench } from '../../components/icons'
import { useTheme } from '../../components/theme'
import { useAction } from '../../components/useAction'
import { askAi, isLive, runBackup, useAppsWhen, useGaming, useHome, useLive, useModes, useObs, usePanel, useSoundWhen, useTidy } from '../../core/api'
import { setVideoLink } from '../tools/link'
import { goTo, selectGame } from '../../core/goto'
import type { ModuleId } from '../../core/menu'
import { setPrefs, usePrefs } from '../../core/prefs'
import { editMenu } from '../../components/menuEditing'
import { recipient } from '../gaming/aiPrivacy'
import { choices, toPicks, type Pick } from './aiAsk'
import { AskPanel } from './AskPanel'
import type { Ask, AskContext } from './asks'
import { grasp, speaksOfApps, speaksOfSound } from './english'
import { showGuide } from '../setup/guide'
import { actionCommands, pages, staticCommands, suggestedIds, type Command, type IconName } from './commands'
import { search, tokenize } from './match'
import { onOpenSearch } from './openSearch'

const icons: Record<IconName, ReactNode> = {
  grid: <IconGrid />, shield: <IconShield />, server: <IconServer />, broom: <IconBroom />, twitch: <IconTwitch />, gamepad: <IconGamepad />,
  scissors: <IconScissors />, gear: <IconGear />, sliders: <IconSliders />, theme: <IconSun />, archive: <IconArchive />, bolt: <IconBolt />, help: <IconHelp />, wrench: <IconWrench />,
}

/** Une ligne de résultat : une commande du catalogue, un jeu ou une sauvegarde de l'utilisateur */
interface Entry extends Command {
  discreet?: boolean
  run?: () => void | Promise<unknown>
  /** Une action que Hune fait lui-même */
  ask?: Ask
  /** Un exemple de demande, à mettre dans le champ */
  example?: string
  /** La ligne « Demander à l'IA » */
  toAi?: boolean
}

const askEntry = (a: Ask): Entry => ({ id: a.id, title: a.title, sub: a.sub, words: '', icon: a.icon, ask: a })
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
  const [theme, toggleTheme] = useTheme()
  const prefs = usePrefs()
  const gaming = useGaming(0).data
  const games = gaming?.library ?? []
  const jobs = useHome(0).data?.backups ?? []
  const act = useAction()
  const [chosen, setChosen] = useState<Ask | null>(null)
  // Réponse de l'IA, valable seulement pour la phrase envoyée
  const [answer, setAnswer] = useState<{ text: string; picks: Pick[] } | null>(null)
  // La liste des applis prend une à trois secondes à Windows : seulement si on parle d'ouvrir ou de fermer.
  const [appsWanted, setAppsWanted] = useState(false)
  const apps = useAppsWhen(appsWanted)
  const sound = useSoundWhen(speaksOfSound(query))
  const panel = usePanel().data?.available ?? false
  const modes = useModes().data
  const live = useLive().data
  const obs = useObs().data
  const tidy = useTidy().data

  const actions = {
    theme: toggleTheme,
    text: () => setPrefs({ text: prefs.text === 'large' ? 'normal' : 'large' }),
    'text-small': () => setPrefs({ text: prefs.text === 'small' ? 'normal' : 'small' }),
    menu: () => setPrefs({ menu: !prefs.menu }),
    'edit-menu': editMenu,
    motion: () => setPrefs({ motion: !prefs.motion }),
    ascii: () => setPrefs({ ascii: !prefs.ascii }),
    hints: () => setPrefs({ menuHints: !prefs.menuHints }),
    tour: () => showGuide({ view: 'ask' }),
  }
  const entries: Entry[] = [
    // Un module renommé dans le menu se trouve aussi par son nouveau nom.
    ...staticCommands.map((c) => (c.id in prefs.names ? { ...c, words: `${c.words} ${prefs.names[c.id as ModuleId]}` } : c)),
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
  const context: AskContext = { modes, choices: apps.data, obs, live, backups: jobs, games, now: sound, panel, tidy }
  const { asks, note } = grasp(query, context)
  const replaced = new Set(asks.flatMap((a) => a.replaces ?? []))
  const found = search(query, entries).filter((e) => !replaced.has(e.id))
  const waiting = appsWanted && !apps.data && !apps.failed && modes?.available === true && speaksOfApps(query) && !asks.length

  // L'IA ne sert que si Hune n'a pas compris, et seulement quand on la choisit.
  const ai = gaming?.settings
  const answered = answer?.text === query.trim() ? answer : null
  const to = ai && recipient(ai.aiKind, ai.aiBaseUrl)
  const aiEntry: Entry[] = ai?.aiReady && !asks.length && !answered && tokenize(query).length >= 2
    ? [{ id: 'ask-ai', title: act.busy ? 'L’IA cherche…' : 'Demander à l’IA', sub: to ? `Ta phrase est envoyée à ${to}` : 'Ta phrase reste sur ton PC', words: '', icon: 'help', toAi: true }] : []
  const fromAi = (answered?.picks ?? []).flatMap((p): Entry[] => {
    if ('command' in p) return entries.filter((e) => e.id === p.command)
    const own = grasp(p.phrase, context).asks.map(askEntry)
    return own.length ? own : search(p.phrase, entries, 1) // mode pas encore réglé, OBS fermé…
  }).filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i)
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
