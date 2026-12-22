// Onglets d'une page longue : une partie affichée à la fois.
// Tous les panneaux restent dans la page (attribut `hidden`) : un texte en cours de saisie
// n'est pas perdu, et la recherche Ctrl+K retrouve une carte même dans un autre onglet (core/goto.ts).
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface Tab { id: string; label: string; content: ReactNode }

export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const [current, setCurrent] = useState(tabs[0].id)
  const list = useRef<HTMLDivElement>(null)

  // Flèches, Début et Fin : le clavier attendu pour des onglets
  function onKeyDown(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === current)
    const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setCurrent(tabs[next].id)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next].focus()
  }

  return (
    <>
      <div ref={list} className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button
            key={t.id} id={`tab-${t.id}`} type="button" role="tab"
            aria-selected={t.id === current} aria-controls={`panel-${t.id}`} tabIndex={t.id === current ? 0 : -1}
            onClick={() => setCurrent(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`panel-${t.id}`} className="tab-panel" role="tabpanel" aria-labelledby={`tab-${t.id}`} hidden={t.id !== current}>
          {t.content}
        </div>
      ))}
    </>
  )
}
