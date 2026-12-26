// Appliquer un changement d'allure (looks.ts), et garder de quoi revenir en arrière.
import { setTheme, type Theme } from '../../components/theme'
import { getPrefs, setPrefs, type Prefs } from '../../core/prefs'
import { loadBoard, postBoard, type Board } from '../overview/layout'
import type { Look, LookChange } from './looks'

export const readLook = (): Look => ({
  prefs: getPrefs(),
  theme: typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark' satisfies Theme,
  board: loadBoard(),
})

/** Ce qu'il faut remettre, et rien de plus : un réglage changé à la main entre-temps ne bouge pas. */
interface Before { group: number; at: number; prefs: Partial<Prefs>; theme?: Theme; board?: Board }
let past: Before[] = []
let groups = 0

/** Rend de quoi défaire ce changement. Plusieurs changements d'une même phrase se défont ensemble. */
export function changeLook(change: LookChange): number {
  const now = readLook()
  const next = change(now)
  const keys = (Object.keys(now.prefs) as (keyof Prefs)[]).filter((k) => next.prefs[k] !== now.prefs[k])
  const last = past.at(-1)
  const at = Date.now()
  const group = last && at - last.at < 1000 ? last.group : ++groups
  past = [...past, {
    group, at, prefs: Object.fromEntries(keys.map((k) => [k, now.prefs[k]])),
    ...(next.theme !== now.theme && { theme: now.theme }), ...(next.board !== now.board && { board: now.board }),
  }].slice(-40)
  if (keys.length) setPrefs(Object.fromEntries(keys.map((k) => [k, next.prefs[k]])))
  if (next.theme !== now.theme) setTheme(next.theme)
  if (next.board !== now.board) postBoard(next.board)
  return group
}

/** Le dernier changement, ou celui du bouton cliqué. Faux s'il n'y a rien à annuler. */
export function undoLook(group = past.at(-1)?.group): boolean {
  const mine = past.filter((b) => b.group === group).reverse()
  past = past.filter((b) => b.group !== group)
  for (const b of mine) {
    if (Object.keys(b.prefs).length) setPrefs(b.prefs)
    if (b.theme) setTheme(b.theme)
    if (b.board) postBoard(b.board)
  }
  return mine.length > 0
}
