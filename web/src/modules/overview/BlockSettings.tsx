// « Régler » un bloc : son nom, sa taille, sa couleur et ce qu'il montre, avec le vrai bloc à côté.
import { useEffect, useRef, type ReactNode } from 'react'
import { Choice } from '../settings/fields'
import { blockRules, countChoices, flipIn, HEAD, shows, TITLE_MAX, tints, type BlockOptions } from './blockOptions'
import { MAX_H, MAX_W, type Placed, type Size, type WidgetInfo } from './layout'

export interface PickItem { id: string; label: string }

interface Props {
  info: WidgetInfo
  widget: Placed
  options: BlockOptions
  /** Éléments à cocher un par un (machines, disques…) */
  items: PickItem[]
  preview: ReactNode
  onSize: (s: Size) => void
  onOptions: (o: BlockOptions) => void
  onClose: () => void
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

export function BlockSettings({ info, widget, options, items, preview, onSize, onOptions, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  const rules = blockRules[info.id]
  const set = (change: Partial<BlockOptions>) => {
    const next = { ...options, ...change }
    onOptions(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)))
  }
  const flip = (part: string) => set({ flip: flipIn(options.flip, part) })
  const parts = [...(rules.title ? [{ id: HEAD, label: 'Le titre du bloc' }] : []), ...(rules.parts ?? [])]
  const pristine = Object.keys(options).length === 0

  return (
    // <dialog> natif : focus gardé dans la fenêtre, Échap pour fermer
    <dialog ref={ref} className="action-dialog block-settings" aria-labelledby="block-settings-title" onClose={onClose}>
      <header>
        <h2 id="block-settings-title">{info.name}</h2>
        <p className="muted small">{info.hint}</p>
      </header>
      <div className="block-preview" data-wide={widget.w > 1 || undefined}>{preview}</div>
      <div className="block-fields">
        {rules.title && (
          <label className="block-name">Nom
            <input className="input" value={options.title ?? ''} maxLength={TITLE_MAX} placeholder={info.name} spellCheck={false} onChange={(e) => set({ title: e.target.value || undefined })} />
          </label>
        )}
        <fieldset>
          <legend>Taille</legend>
          <div className="size-picker">
            <div className="size-grid" style={{ gridTemplateColumns: `repeat(${MAX_W}, 1fr)` }}>
              {range(MAX_H).flatMap((h) => range(MAX_W).map((w) => (
                <button
                  key={`${w}-${h}`} type="button" className={w <= widget.w && h <= widget.h ? 'is-on' : ''}
                  aria-label={`${w} en largeur, ${h} en hauteur`} aria-pressed={w === widget.w && h === widget.h}
                  onClick={() => onSize({ w, h })}
                />
              )))}
            </div>
            <span className="muted small">{`${widget.w} en largeur, ${widget.h} en hauteur`}</span>
          </div>
        </fieldset>
        <fieldset>
          <legend>Couleur</legend>
          <div className="tint-picker">
            <button type="button" aria-label="Aucune" title="Aucune" aria-pressed={!options.tint} onClick={() => set({ tint: undefined })} />
            {tints.map((t) => <button key={t.value} type="button" data-tint={t.value} aria-label={t.text} title={t.text} aria-pressed={options.tint === t.value} onClick={() => set({ tint: t.value })} />)}
          </div>
        </fieldset>
        {rules.count && (
          <fieldset>
            <legend>Nombre de lignes</legend>
            <Choice label="Nombre de lignes" value={options.count ?? 0} options={[0, ...countChoices].map((n) => ({ value: n, text: n === 0 ? 'Auto' : n === 99 ? 'Tout' : String(n) }))} onChange={(n) => set({ count: n || undefined })} />
          </fieldset>
        )}
        {parts.length > 0 && (
          <fieldset>
            <legend>Afficher</legend>
            {parts.map((p) => (
              <label key={p.id} className="check small"><input type="checkbox" checked={shows(info.id, options, p.id)} onChange={() => flip(p.id)} /> {p.label}</label>
            ))}
          </fieldset>
        )}
        {rules.pick && items.length > 0 && (
          <fieldset>
            <legend>{rules.pick}</legend>
            {items.map((x) => (
              <label key={x.id} className="check small"><input type="checkbox" checked={!options.hide?.includes(x.id)} onChange={() => set({ hide: flipIn(options.hide, x.id) })} /> {x.label}</label>
            ))}
          </fieldset>
        )}
      </div>
      <div className="row-buttons">
        <button type="button" className="button button-sm" disabled={pristine} onClick={() => onOptions({})}>Réglages d’origine</button>
        <button type="button" className="button button-primary button-sm" autoFocus onClick={() => ref.current?.close()}>C’est bon</button>
      </div>
    </dialog>
  )
}
