// De quoi garder des pages courtes : l'explication existe toujours, mais on la demande.
// - Help  : bulle « ? » à côté d'un mot, texte pris dans core/glossary.ts
// - HowTo : marche à suivre pliée (« Où trouver ce lien ? »)
// - Fold  : partie technique d'une page, pliée par défaut, choix gardé dans le navigateur
import { useId, useRef, useState, type ReactNode, type ToggleEvent } from 'react'
import { glossary, type Term } from '../core/glossary'

/** L'attribut HTML `popover` donne sans code : clic ailleurs ou Échap pour fermer, et jamais coupée par une carte. */
export function Help({ term }: { term: Term }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)

  // Sous le bouton, ou au-dessus s'il n'y a pas la place ; toujours dans l'écran.
  function place(e: ToggleEvent<HTMLSpanElement>) {
    if (e.newState !== 'open' || !button.current) return
    const b = button.current.getBoundingClientRect()
    const bubble = e.currentTarget
    const { offsetWidth: w, offsetHeight: h } = bubble
    bubble.style.left = `${Math.max(12, Math.min(b.left + b.width / 2 - w / 2, document.documentElement.clientWidth - w - 12))}px`
    bubble.style.top = `${b.bottom + h + 16 > window.innerHeight ? Math.max(8, b.top - h - 8) : b.bottom + 8}px`
  }

  return (
    <>
      <button ref={button} type="button" className="help" popoverTarget={id} aria-label="Qu’est-ce que c’est ?">?</button>
      <span id={id} popover="auto" className="help-bubble" onToggle={place}>{glossary[term]}</span>
    </>
  )
}

export function HowTo({ title = 'Comment faire ?', children, open }: { title?: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="howto" open={open}>
      <summary>{title}</summary>
      <div className="howto-body">{children}</div>
    </details>
  )
}

/** Trois étapes pour créer le lien d'un salon Discord : la même aide partout où on le demande. */
export const DiscordHowTo = () => (
  <HowTo title="Où trouver ce lien ?">
    <ol>
      <li>Sur Discord, clique sur la roue dentée du salon qui recevra les messages.</li>
      <li>Ouvre <b>Intégrations</b>, puis <b>Webhooks</b>, puis <b>Nouveau webhook</b>.</li>
      <li>Clique sur <b>Copier l’URL du webhook</b> et colle-la ici.</li>
    </ol>
  </HowTo>
)

export function Fold({ id, title, hint, children }: { id: string; title: string; hint: string; children: ReactNode }) {
  const key = `hune-fold-${id}`
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) === 'open' } catch { return false }
  })
  const onToggle = (e: ToggleEvent<HTMLDetailsElement>) => {
    const next = e.currentTarget.open
    setOpen(next)
    try { localStorage.setItem(key, next ? 'open' : 'closed') } catch { /* navigation privée */ }
  }
  return (
    <details className="fold mt" open={open} onToggle={onToggle}>
      <summary><span><b>{title}</b><span className="muted small">{hint}</span></span></summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}
