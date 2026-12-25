// Carte « Couleurs » : on clique sur un aperçu, Hune change tout de suite.
import type { CSSProperties } from 'react'
import { setTheme, useTheme } from '../../components/theme'
import { Card } from '../../components/ui'
import { colorsOf, palettes, type Glow, type PaletteId, type Tint } from '../../core/palettes'
import { setPrefs, usePrefs } from '../../core/prefs'
import { Choice, Row } from './fields'

const tiles: { id: PaletteId; label: string }[] = [{ id: 'hune', label: 'Noir et blanc' }, ...palettes, { id: 'custom', label: 'Mes couleurs' }]
// Le noir et blanc, redit ici : son aperçu doit rester juste quand un autre thème est affiché.
const plain = {
  dark: { '--bg': '#0b0b0a', '--panel': '#161615', '--fg': '#ecebe4', '--dim': '#a3a29a', '--rule': '#30302d' },
  light: { '--bg': '#f4f3ee', '--panel': '#fbfaf6', '--fg': '#151514', '--dim': '#5a5a54', '--rule': '#dad9d1' },
}

export function ColorsCard() {
  const { palette, glow, tint } = usePrefs()
  const [theme] = useTheme()
  const setTint = (i: 0 | 1, color: string) => setPrefs({ tint: (i === 0 ? [color, tint[1]] : [tint[0], color]) as Tint })

  return (
    <Card anchor="colors" title="Couleurs" className="theme-card">
      <div className="theme-grid" role="group" aria-label="Couleurs de Hune">
        {tiles.map((t) => {
          const colors = colorsOf(t.id, theme, glow, tint)
          const style = { ...(colors ?? { ...plain[theme], '--glow-1': 'transparent', '--glow-2': 'transparent', '--glow-3': 'transparent' }) } as CSSProperties
          return (
            <button key={t.id} type="button" className="theme-tile" aria-pressed={palette === t.id} onClick={() => setPrefs({ palette: t.id })}>
              <span className="theme-view" style={style} aria-hidden><i /><span><b /><b /></span></span>
              <span className="theme-name">{t.label}{palette === t.id && <span aria-hidden>✓</span>}</span>
            </button>
          )
        })}
      </div>
      <ul className="settings-list">
        {palette === 'custom' && (
          <Row label="Mes deux couleurs" hint="Elles se fondent l’une dans l’autre. Hune règle la clarté pour que tout reste lisible.">
            <div className="theme-tints">
              <label><input type="color" value={tint[0]} onChange={(e) => setTint(0, e.target.value)} />Première</label>
              <label><input type="color" value={tint[1]} onChange={(e) => setTint(1, e.target.value)} />Deuxième</label>
            </div>
          </Row>
        )}
        <Row label="Fond" hint="Chaque thème existe en sombre et en clair.">
          <Choice label="Fond" value={theme} options={[{ value: 'dark', text: 'Sombre' }, { value: 'light', text: 'Clair' }]} onChange={setTheme} />
        </Row>
        {palette !== 'hune' && (
          <Row label="Force du dégradé" hint="Discret pour lire longtemps, vif pour se faire plaisir.">
            <Choice<Glow> label="Force du dégradé" value={glow} options={[{ value: 'soft', text: 'Discret' }, { value: 'normal', text: 'Normal' }, { value: 'vivid', text: 'Vif' }]} onChange={(v) => setPrefs({ glow: v })} />
          </Row>
        )}
      </ul>
    </Card>
  )
}
