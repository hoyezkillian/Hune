import { useTheme } from '../../components/theme'
import { usePrefs } from '../../core/prefs'
import type { PanelTheme } from '../../core/types'

/** Les couleurs de Hune en ce moment, comme le panneau les attend */
export function useHuneTheme(): PanelTheme {
  const [mode] = useTheme()
  const { palette, glow, tint } = usePrefs()
  return { mode, palette, glow, tint }
}
