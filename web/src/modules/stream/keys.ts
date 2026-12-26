// Lire et afficher des raccourcis. L'agent garde « Ctrl+Shift+1 » (agent/internal/shortcuts/keys.go)
// et vérifie lui-même que la combinaison convient.
import type { ShortcutAction } from '../../core/types'

const modifiers = [16, 17, 18, 20, 91, 92, 93, 225] // Maj, Ctrl, Alt, Verr. maj, Windows, AltGr
const byCode: Record<number, string> = {
  19: 'Pause', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 45: 'Insert', 46: 'Delete', 145: 'ScrollLock',
}

type Press = Pick<KeyboardEvent, 'code' | 'keyCode' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>

/** Touches enfoncées → « Ctrl+Shift+1 ». null tant qu'il n'y a que Ctrl, Alt ou Maj ; '' si la touche ne convient pas. */
export function readKeys(e: Press): string | null {
  if (modifiers.includes(e.keyCode)) return null
  // keyCode, et non key : c'est le code de Windows, le même quelle que soit la disposition du clavier.
  const code = e.keyCode
  const pad = /^Numpad(\d|Multiply|Add|Subtract|Decimal|Divide)$/.exec(e.code)
  const key = pad ? `Num${pad[1]}`
    : (code >= 65 && code <= 90) || (code >= 48 && code <= 57) ? String.fromCharCode(code)
    : code >= 112 && code <= 135 ? `F${code - 111}`
    : byCode[code]
  if (!key || e.metaKey) return ''
  return `${e.ctrlKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${key}`
}

const french: Record<string, string> = {
  Shift: 'Maj', Space: 'Espace', PageUp: 'Page haut', PageDown: 'Page bas', End: 'Fin', Home: 'Début', Left: '←', Up: '↑', Right: '→', Down: '↓', Insert: 'Inser', Delete: 'Suppr', ScrollLock: 'Arrêt défil',
  NumMultiply: 'Pavé ×', NumAdd: 'Pavé +', NumSubtract: 'Pavé −', NumDecimal: 'Pavé .', NumDivide: 'Pavé ÷',
}

/** « Ctrl+Shift+1 » → ['Ctrl', 'Maj', '1'] */
export const showKeys = (keys: string) => keys.split('+').map((k) => french[k] ?? k.replace(/^Num(\d)$/, 'Pavé $1'))

/** Des touches pour commencer : une par scène, une pour le micro. Rien n'est remplacé. */
export function suggestKeys(actions: ShortcutAction[]): Record<string, string> {
  const used = new Set(actions.map((a) => a.keys).filter(Boolean))
  const out: Record<string, string> = {}
  const give = (a: ShortcutAction | undefined, keys: string) => {
    if (a && !a.keys && !a.missing && !used.has(keys)) out[a.id] = keys
  }
  actions.filter((a) => a.group === 'scene').slice(0, 9).forEach((a, i) => give(a, `Ctrl+Shift+${i + 1}`))
  give(actions.find((a) => a.group === 'sound' && a.mic), 'Ctrl+Alt+M')
  return out
}
