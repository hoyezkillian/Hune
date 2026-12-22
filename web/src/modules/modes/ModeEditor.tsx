// Choisir ce qu'un mode ouvre et ferme. La première fois, Hune propose un contenu de départ
// tiré de ce qui est installé : rien n'est gardé tant qu'on n'a pas cliqué sur Enregistrer.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Card } from '../../components/ui'
import { useAction } from '../../components/useAction'
import { isLive, saveMode, useModeChoices } from '../../core/api'
import type { Mode, ModeChoices, ModeItem, ModeProgram } from '../../core/types'
import { isBrowser, modeInfo, parseSite } from './modes'

interface Props { mode: Mode; onClose: () => void; onSaved: () => void }

/** S'ouvre sous les cartes : on descend jusqu'à lui pour qu'on le voie. */
export function ModeEditor(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [])
  return <div ref={box} className="mode-anchor"><Editor {...props} /></div>
}

function Editor({ mode, onClose, onSaved }: Props) {
  const { data, error, reload } = useModeChoices()
  const title = `Régler le mode ${modeInfo[mode.id].name}`
  const close = <button type="button" className="button button-sm" onClick={onClose}>Annuler</button>
  if (!data) {
    return (
      <Card title={title} className="mt" action={close}>
        {error
          ? <div className="mode-retry"><p>Windows n’a pas donné la liste de tes applis.</p><button type="button" className="button button-sm" onClick={reload}>Réessayer</button></div>
          : <p className="muted">Hune cherche tes applis, quelques secondes…</p>}
      </Card>
    )
  }
  return <Form mode={mode} choices={data} title={title} close={close} onSaved={onSaved} />
}

function Form({ mode, choices, title, close, onSaved }: { mode: Mode; choices: ModeChoices; title: string; close: ReactNode; onSaved: () => void }) {
  const start = mode.configured ? mode : choices.suggestions[mode.id]
  const [open, setOpen] = useState<ModeItem[]>(start.open)
  const [shut, setShut] = useState<ModeProgram[]>(start.close)
  const save = useAction(onSaved)
  const suggested = !mode.configured && open.length + shut.length > 0

  const addItem = (it: ModeItem) => setOpen((l) => (l.some((x) => x.id === it.id) ? l : [...l, it]))
  const browser = shut.find((p) => isBrowser(p.name))

  return (
    <Card title={title} className="mt mode-editor" action={close}>
      {suggested && <p className="muted">Voici une proposition d’après ce que tu as sur ton PC. Retire ou ajoute ce que tu veux.</p>}
      <div className="mode-columns">
        <section>
          <h3>À ouvrir</h3>
          <Chips items={open.map((i) => ({ key: i.id, label: i.name }))} empty="Rien pour l’instant." onRemove={(k) => setOpen((l) => l.filter((i) => i.id !== k))} />
          <Picker
            label="Ajouter une appli ou un site"
            placeholder="Spotify, netflix.com…"
            options={choices.apps.filter((a) => !open.some((i) => i.id === a.id)).map((a) => ({ key: a.id, label: a.name }))}
            onPick={(o) => addItem({ kind: 'app', id: o.key, name: o.label })}
            extra={(text) => {
              const s = parseSite(text)
              return s && !open.some((i) => i.id === s.id) ? { label: `Ouvrir le site ${s.name}`, pick: () => addItem({ kind: 'site', ...s }) } : null
            }}
          />
        </section>
        <section>
          <h3>À fermer</h3>
          <Chips items={shut.map((p) => ({ key: p.name, label: p.label }))} empty="Rien pour l’instant." onRemove={(k) => setShut((l) => l.filter((p) => p.name !== k))} />
          <Picker
            label="Ajouter une appli ouverte en ce moment"
            placeholder="Chercher…"
            options={choices.running.filter((r) => !shut.some((p) => p.name === r.name)).map((r) => ({ key: r.name, label: r.label, note: r.windowed ? undefined : 'en arrière-plan' }))}
            onPick={(o) => setShut((l) => [...l, { name: o.key, label: o.label }])}
          />
          <p className="muted small">Une appli manque ? Ouvre-la, puis reviens ici.</p>
        </section>
      </div>
      {browser && <p className="notice accent-warning small">{browser.label} sera fermé avec tous ses onglets. Si tu utilises Hune dedans, sa page se fermera aussi.</p>}
      <div className="row-buttons">
        <button type="button" className="button button-primary" disabled={save.busy || !isLive || (open.length + shut.length === 0 && !mode.configured)}
          onClick={() => save.run(() => saveMode(mode.id, { open, close: shut }))}>
          {save.busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        {!isLive && <span className="muted small">Démo : l’enregistrement marche dans l’application.</span>}
      </div>
      {save.msg && !save.msg.ok && <p className="accent-text-warn small">{save.msg.text}</p>}
    </Card>
  )
}

function Chips({ items, empty, onRemove }: { items: { key: string; label: string }[]; empty: string; onRemove: (key: string) => void }) {
  if (!items.length) return <p className="muted small mode-none">{empty}</p>
  return (
    <ul className="mode-chips">
      {items.map((i) => (
        <li key={i.key}>{i.label}<button type="button" aria-label={`Retirer ${i.label}`} onClick={() => onRemove(i.key)}>×</button></li>
      ))}
    </ul>
  )
}

interface Option { key: string; label: string; note?: string }

/** Champ de recherche avec la liste juste en dessous : un clic ajoute. */
function Picker({ label, placeholder, options, onPick, extra }: {
  label: string
  placeholder: string
  options: Option[]
  onPick: (o: Option) => void
  extra?: (text: string) => { label: string; pick: () => void } | null
}) {
  const id = useId()
  const [text, setText] = useState('')
  const q = text.trim().toLowerCase()
  const found = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options
  const more = extra?.(text)
  return (
    <div className="mode-picker">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input" value={text} placeholder={placeholder} autoComplete="off" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (more) more.pick()
          else if (q && found[0]) onPick(found[0])
          else return
          setText('')
        }} />
      <ul>
        {more && <li><button type="button" className="rowbtn" onClick={() => { more.pick(); setText('') }}><span aria-hidden>+</span> {more.label}</button></li>}
        {found.map((o) => (
          <li key={o.key}><button type="button" className="rowbtn" onClick={() => { onPick(o); setText('') }}><span aria-hidden>+</span> {o.label}{o.note && <span className="muted small">{o.note}</span>}</button></li>
        ))}
        {!more && !found.length && <li className="muted small mode-none">{q ? 'Aucune appli à ce nom.' : 'Rien d’autre à ajouter.'}</li>}
      </ul>
    </div>
  )
}
