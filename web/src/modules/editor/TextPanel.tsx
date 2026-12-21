// Carte « Textes » : la liste des textes posés sur la vidéo et le réglage de celui qu'on modifie.
import type { EditorSegment, EditorText } from '../../core/types'
import { ANIMS, COLORS, FONTS, PRESETS, SIZES, STYLES, cssFamily, textPx } from './fonts'
import { fmtTime, textShown } from './segments'

const POSITIONS = [7, 8, 9, 4, 5, 6, 1, 2, 3] // ordre d'affichage de la grille (haut à gauche d'abord)
const POS_LABEL: Record<number, string> = { 7: 'en haut à gauche', 8: 'en haut', 9: 'en haut à droite', 4: 'à gauche', 5: 'au centre', 6: 'à droite', 1: 'en bas à gauche', 2: 'en bas', 3: 'en bas à droite' }

export function TextPanel({ texts, segments, selected, now, onSelect, onChange, onAdd, onReplay }: {
  texts: EditorText[]; segments: EditorSegment[]; selected: number | null; now: () => number
  onSelect: (i: number | null) => void; onChange: (list: EditorText[]) => void; onAdd: () => void; onReplay: () => void
}) {
  const t = selected !== null ? texts[selected] : undefined
  const set = (patch: Partial<EditorText>) => {
    if (selected === null) return
    onChange(texts.map((x, i) => (i === selected ? { ...x, ...patch } : x)))
  }
  return (
    <div className="text-panel">
      {texts.length === 0 && !t && (
        <p className="empty muted">Un titre, une réaction, le nom de ta chaîne… Place la vidéo au bon moment, puis « Ajouter un texte » : il s’affiche sur l’aperçu.</p>
      )}
      {texts.length > 0 && (
        <ul className="items text-list">
          {texts.map((x, i) => (
            <li key={i} className={i === selected ? 'is-selected' : ''}>
              <button type="button" className="text-list-main" onClick={() => onSelect(i === selected ? null : i)} aria-expanded={i === selected}>
                <span className="text-swatch" style={{ background: x.color }} aria-hidden />
                <span className="text-list-text" style={{ fontFamily: cssFamily(x.font) }}>{x.text || '(vide)'}</span>
                <span className="muted small mono">{x.always ? 'tout le long' : `${fmtTime(x.start)} → ${fmtTime(x.end)}`}</span>
              </button>
              {!textShown(x, segments) && segments.length > 0 && <span className="accent-text-warn small">hors des morceaux gardés : il n’apparaîtra pas</span>}
              <button type="button" className="button button-sm" onClick={() => { onChange(texts.filter((_, k) => k !== i)); onSelect(null) }} aria-label={`Supprimer le texte ${i + 1}`}>✕</button>
            </li>
          ))}
        </ul>
      )}

      {t && selected !== null && (
        <div className="text-edit">
          <label className="text-field">Texte
            <textarea className="input" rows={2} maxLength={300} value={t.text} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => set({ text: e.target.value })} />
          </label>

          <Field label="Styles rapides">
            <div className="chip-row">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" className="chip" title={p.hint} onClick={() => { set({ ...p.style, px: undefined, at: undefined }); onReplay() }}>
                  <span style={{ fontFamily: cssFamily(p.style.font) }}>{p.label}</span>
                </button>
              ))}
            </div>
          </Field>

          <Field label="Police">
            <div className="font-grid">
              {FONTS.map((f) => (
                <button key={f.id} type="button" className={`font-opt${t.font === f.id ? ' is-on' : ''}`} aria-pressed={t.font === f.id} title={f.hint} onClick={() => set({ font: f.id })}>
                  <span className="font-sample" style={{ fontFamily: cssFamily(f.id) }}>Aa</span>
                  <span className="small">{f.label}</span>
                </button>
              ))}
            </div>
          </Field>

          <p className="muted small text-tip">Sur l’aperçu : glisse le texte où tu veux, tire le petit carré blanc pour l’agrandir.</p>

          <Field label="Taille">
            <div className="text-size-row">
              <div className="seg">
                {SIZES.map((s) => { const on = !t.px && t.size === s.id; return <button key={s.id} type="button" className={on ? 'is-on' : ''} aria-pressed={on} onClick={() => set({ size: s.id, px: undefined })}>{s.label}</button> })}
              </div>
              <input type="range" min={12} max={400} step={1} value={textPx(t)} aria-label="Taille libre" onChange={(e) => set({ px: Number(e.target.value) })} />
              <span className="mono small">{textPx(t)}</span>
            </div>
          </Field>

          <div className="text-row">
            <Field label="Style">
              <div className="seg">
                {STYLES.map((s) => <button key={s.id} type="button" className={t.style === s.id ? 'is-on' : ''} aria-pressed={t.style === s.id} onClick={() => set({ style: s.id })}>{s.label}</button>)}
              </div>
            </Field>
          </div>

          <Field label="Couleur">
            <div className="chip-row">
              {COLORS.map((c) => (
                <button key={c.hex} type="button" className={`color-dot${t.color.toLowerCase() === c.hex ? ' is-on' : ''}`} style={{ background: c.hex }} title={c.label} aria-label={c.label} aria-pressed={t.color.toLowerCase() === c.hex} onClick={() => set({ color: c.hex })} />
              ))}
              <label className="color-more" title="Autre couleur">
                <input type="color" value={t.color} onChange={(e) => set({ color: e.target.value })} aria-label="Autre couleur" />
                <span className="small">autre…</span>
              </label>
            </div>
          </Field>

          <div className="text-row">
            <Field label={t.at ? 'Position (libre)' : 'Position'}>
              <div className="pos-grid" role="group" aria-label="Position">
                {POSITIONS.map((p) => (
                  <button key={p} type="button" className={!t.at && t.pos === p ? 'is-on' : ''} aria-pressed={!t.at && t.pos === p} aria-label={POS_LABEL[p]} title={POS_LABEL[p]} onClick={() => set({ pos: p, at: undefined })}><span /></button>
                ))}
              </div>
            </Field>
            <Field label="Apparition">
              <div className="seg seg-col">
                {ANIMS.map((a) => <button key={a.id} type="button" className={t.anim === a.id ? 'is-on' : ''} aria-pressed={t.anim === a.id} onClick={() => { set({ anim: a.id }); onReplay() }}>{a.label}</button>)}
              </div>
            </Field>
          </div>

          <Field label="Quand ?">
            <div className="seg">
              <button type="button" className={!t.always ? 'is-on' : ''} aria-pressed={!t.always} onClick={() => set({ always: false })}>À un moment</button>
              <button type="button" className={t.always ? 'is-on' : ''} aria-pressed={t.always} onClick={() => set({ always: true })}>Tout le long</button>
            </div>
            {!t.always && (
              <div className="text-when">
                <span>de <b className="mono">{fmtTime(t.start)}</b></span>
                <button type="button" className="button button-sm" onClick={() => { const x = now(); set({ start: x, end: Math.max(t.end, x + 0.5) }) }}>Début ici</button>
                <span>à <b className="mono">{fmtTime(t.end)}</b></span>
                <button type="button" className="button button-sm" onClick={() => { const x = now(); if (x > t.start + 0.2) set({ end: x }) }}>Fin ici</button>
              </div>
            )}
          </Field>

          <button type="button" className="button button-primary button-sm" onClick={() => onSelect(null)}>C’est bon</button>
        </div>
      )}

      {!t && <button type="button" className="button button-primary button-sm text-add" onClick={onAdd}>+ Ajouter un texte</button>}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-fieldset">
      <span className="text-label muted small">{label}</span>
      {children}
    </div>
  )
}
