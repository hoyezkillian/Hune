// Réglages d'allure partagés par le chat, le défi et l'habillage des images.
import { useEffect, useRef, useState } from 'react'

export function Slider({ label, value, min, max, step, show, onSet }: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onSet: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const v = draft ?? value
  const done = () => { if (draft !== null && draft !== value) onSet(draft); setDraft(null) }
  return (
    <label className="stat-label chat-slider"><span>{label} <b>{show(v)}</b></span>
      <input type="range" min={Math.min(min, value)} max={Math.max(max, value)} step={step} value={v} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} />
    </label>
  )
}

/** La palette du système envoie une valeur à chaque mouvement : seule la dernière compte. */
export function DelayedColor({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const latest = useRef(onPick)
  useEffect(() => { latest.current = onPick })
  useEffect(() => {
    if (draft === null) return
    const id = setTimeout(() => { latest.current(draft); setDraft(null) }, 300)
    return () => clearTimeout(id)
  }, [draft])
  return <label className="color-more small"><input type="color" value={draft ?? value} onChange={(e) => setDraft(e.target.value)} />Autre</label>
}

/** Une ligne de couleurs : quelques-unes prêtes, puis toutes les autres */
export function Colors({ label, value, list, busy, onPick }: { label: string; value: string; list: [value: string, label: string][]; busy: boolean; onPick: (c: string) => void }) {
  const [custom, setCustom] = useState(value.startsWith('#') ? value : '#0b0b0a') // gardée quand on enlève la couleur
  const pick = (c: string) => { if (c.startsWith('#')) setCustom(c); onPick(c) }
  return (
    <div>
      <p className="stat-label">{label}</p>
      <div className="chip-row">
        {list.map(([c, name]) => <button key={c || 'none'} type="button" className={`button button-sm${value === c ? ' is-on' : ''}`} aria-pressed={value === c} disabled={busy} onClick={() => pick(c)}>{name}</button>)}
        <button type="button" className="button button-sm" disabled={busy} onClick={() => { const c = panelColor(); if (c) pick(c) }}>Couleur de Hune</button>
        <DelayedColor value={custom} onPick={pick} />
      </div>
    </div>
  )
}

/** Le fond des cartes de Hune, avec le thème choisi */
function panelColor(): string {
  const c = document.createElement('canvas').getContext('2d')
  if (!c) return ''
  const probe = document.body.appendChild(document.createElement('i'))
  probe.style.color = 'var(--panel)'
  c.fillStyle = getComputedStyle(probe).color
  probe.remove()
  c.fillRect(0, 0, 1, 1)
  return `#${[...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
