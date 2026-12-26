// Piloter son live sans quitter son jeu : des touches du clavier, ou un Stream Deck.
import { useEffect, useRef, useState } from 'react'
import { HowTo } from '../../components/Help'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { installDeckPlugin, pauseShortcuts, saveShortcuts, useShortcuts } from '../../core/api'
import { timeAgo } from '../../core/format'
import type { ShortcutAction, ShortcutGroup, ShortcutsOverview } from '../../core/types'
import { readKeys, showKeys, suggestKeys } from './keys'
import { IconCross } from './sceneIcons'

const groups: { id: ShortcutGroup; title: string }[] = [
  { id: 'scene', title: 'Montrer une scène' },
  { id: 'sound', title: 'Couper ou remettre un son' },
  { id: 'live', title: 'Live et enregistrement' },
  { id: 'challenge', title: 'Ton défi' },
  { id: 'mode', title: 'Modes' },
  { id: 'tool', title: 'Capture d’écran' },
  { id: 'panel', title: 'Par-dessus le jeu' },
]

const hints: Record<string, string> = {
  'panel:toggle': 'L’ouvre, ou te ramène au jeu.',
  'voice:toggle': 'Allume le micro de l’Assistant, puis le coupe.',
  'live:stream': 'Le lance ou l’arrête. Appuie deux fois, pour éviter les accidents.',
  'live:record': 'Le lance ou l’arrête.',
  'challenge:boss': 'Ajoute un boss battu au jeu en cours.',
  'challenge:death': 'Ajoute une mort.',
  'challenge:clock': 'Lance le chrono, ou le met en pause.',
  'tool:capture': 'Photographie l’écran où se trouve ta souris. Colle ensuite avec Ctrl+V.',
  'tool:snip': 'Tu dessines la zone à garder.',
  'live:replay': 'Enregistre les dernières secondes dans une vidéo.',
}

export function ShortcutsPanel() {
  const { data, reload } = useShortcuts()
  if (!data) return null
  return (
    <>
      <Keyboard data={data} reload={reload} />
      <Deck deck={data.deck} reload={reload} />
    </>
  )
}

function Keyboard({ data, reload }: { data: ShortcutsOverview; reload: () => void }) {
  const [choosing, setChoosing] = useState('') // action dont on choisit les touches
  const save = useAction(reload)
  const noScene = !data.actions.some((a) => a.group === 'scene' && !a.missing)
  const ideas = suggestKeys(data.actions)

  return (
    <Card anchor="shortcuts" title="Raccourcis clavier" className="shortcuts">
      <p>Garde les mains sur ton jeu : une touche change de scène ou coupe ton micro. Clique sur « Choisir », puis appuie sur les touches que tu veux.</p>
      {!data.keyboard && <p className="notice small">Les raccourcis clavier marchent quand Hune est ouvert sur un PC Windows.</p>}
      {noScene && <p className="notice small">Ouvre OBS et branche-le dans Studio, onglet « Scènes OBS » : tes scènes et ton micro apparaîtront ici.</p>}
      {data.keyboard && Object.keys(ideas).length > 0 && (
        <button type="button" className="button button-sm" disabled={save.busy} onClick={() => save.run(() => saveShortcuts(ideas))}>Choisir des touches pour moi</button>
      )}
      {save.msg && !save.msg.ok && <p className="accent-text-warn small" role="alert">{save.msg.text}</p>}
      {groups.map((g) => {
        const list = data.actions.filter((a) => a.group === g.id)
        return list.length > 0 && (
          <section key={g.id}>
            <h3>{g.title}</h3>
            <ul>
              {list.map((a) => (
                <ActionRow key={a.id} action={a} enabled={data.keyboard} choosing={choosing === a.id} busy={save.busy}
                  onChoose={() => { save.clear(); setChoosing(a.id) }} onCancel={() => setChoosing('')}
                  onSave={(keys) => { setChoosing(''); save.run(() => saveShortcuts({ [a.id]: keys })) }} />
              ))}
            </ul>
          </section>
        )
      })}
      {data.last && <p className="muted small">Dernier appui, {timeAgo(data.last.at)} : {data.last.label}, <span className={data.last.ok ? '' : 'accent-text-warn'}>{data.last.text}</span>.</p>}
    </Card>
  )
}

export function ActionRow({ action: a, enabled, choosing, busy, onChoose, onCancel, onSave }: {
  action: ShortcutAction; enabled: boolean; choosing: boolean; busy: boolean; onChoose: () => void; onCancel: () => void; onSave: (keys: string) => void
}) {
  const note = a.error || (a.missing ? 'Introuvable : OBS est fermé, ou elle a été supprimée.' : hints[a.id])
  return (
    <li>
      <div className="shortcut-name"><b>{a.label}</b>{note && <span className={`small ${a.error ? 'accent-text-warn' : 'muted'}`}>{note}</span>}</div>
      {choosing ? <KeyCatcher label={a.label} onCancel={onCancel} onKeys={onSave} /> : (
        <button type="button" className="shortcut-keys" disabled={!enabled || busy} onClick={onChoose} aria-label={a.keys ? `Changer les touches de ${a.label} : ${showKeys(a.keys).join(' ')}` : `Choisir les touches de ${a.label}`}>
          {a.keys ? showKeys(a.keys).map((k) => <kbd key={k}>{k}</kbd>) : 'Choisir'}
        </button>
      )}
      {a.keys && !choosing && <button type="button" className="icon-button" disabled={busy} title="Retirer ce raccourci" aria-label={`Retirer le raccourci de ${a.label}`} onClick={() => onSave('')}><IconCross /></button>}
    </li>
  )
}

/** Attend une combinaison. Les raccourcis déjà posés sont coupés pendant ce temps, pour pouvoir les réutiliser. */
function KeyCatcher({ label, onKeys, onCancel }: { label: string; onKeys: (keys: string) => void; onCancel: () => void }) {
  const [bad, setBad] = useState(false)
  const done = useRef({ onKeys, onCancel })
  useEffect(() => { done.current = { onKeys, onCancel } })

  useEffect(() => {
    pauseShortcuts(true).catch(() => {})
    const stop = setTimeout(() => done.current.onCancel(), 18_000) // l'agent les remet après 20 s
    function onKeyDown(e: KeyboardEvent) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return done.current.onCancel()
      const keys = readKeys(e)
      if (keys) done.current.onKeys(keys)
      else if (keys === '') setBad(true)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      clearTimeout(stop)
      window.removeEventListener('keydown', onKeyDown, true)
      pauseShortcuts(false).catch(() => {})
    }
  }, [])

  return (
    <button type="button" className="shortcut-keys is-waiting" autoFocus aria-label={`Appuie sur les touches pour ${label}. Échap pour annuler.`} onClick={onCancel} onBlur={onCancel}>
      {bad ? 'Pas cette touche, essaie autre chose' : 'Appuie sur tes touches…'}
    </button>
  )
}

function Deck({ deck, reload }: { deck: ShortcutsOverview['deck']; reload: () => void }) {
  const add = useAction(reload)
  const install = () => add.run(installDeckPlugin, 'Regarde le logiciel Stream Deck : il te demande si tu veux installer Hune.')
  const ready = deck.connected && !deck.outdated
  return (
    <Card anchor="stream-deck" title="Stream Deck" className="mt shortcuts" action={deck.connected && <span className="muted">branché</span>}>
      <p>{ready
        ? 'Dans le logiciel Stream Deck, glisse « Bouton Hune » sur une touche, puis choisis ce qu’elle fait.'
        : 'Ton live au bout des doigts : scènes, micro et live sur les touches de ton Stream Deck. Chaque touche montre son état : scène affichée, micro coupé, live en cours.'}</p>
      {!ready && <button type="button" className="button button-primary" disabled={add.busy} onClick={install}>{deck.outdated ? 'Mettre à jour le bouton Hune' : 'Ajouter Hune au Stream Deck'}</button>}
      {add.msg && <p className={`small ${add.msg.ok ? 'muted' : 'accent-text-warn'}`}>{add.msg.text}</p>}
      <HowTo title="J’ai un autre boîtier à touches">
        <p>Choisis un raccourci au-dessus, puis règle ton boîtier pour qu’il envoie les mêmes touches. F13 à F24 sont parfaites : aucun clavier ne les a, donc aucun jeu ne s’en sert.</p>
        <p>Pour donner F13 à une action, clique sur « Choisir » puis appuie sur la touche de ton boîtier.</p>
      </HowTo>
    </Card>
  )
}
