// Raccourcis de la démo : les touches se choisissent pour de vrai, mais ne font rien.
import type { ShortcutAction, ShortcutGroup, ShortcutsOverview } from './types'

const action = (group: ShortcutGroup, id: string, label: string, keys = '', more: Partial<ShortcutAction> = {}): ShortcutAction =>
  ({ id: `${group}:${id}`, group, label, keys, on: false, mic: false, error: '', missing: false, ...more })

let state: ShortcutsOverview = {
  keyboard: true,
  actions: [
    action('panel', 'toggle', 'Panneau Hune'),
    { ...action('panel', '', 'Parler à Hune', '', { mic: true }), id: 'voice:toggle' },
    action('scene', 'Ça commence', 'Ça commence', 'Ctrl+Shift+1'),
    action('scene', 'En jeu', 'En jeu', 'Ctrl+Shift+2', { on: true }),
    action('scene', 'Mon écran', 'Mon écran'),
    action('scene', 'Discussion', 'Discussion'),
    action('scene', 'Pause', 'Pause', 'F13'),
    action('sound', 'Micro', 'Micro', 'Ctrl+Alt+M', { mic: true }),
    action('sound', 'Son du PC', 'Son du PC'),
    action('live', 'stream', 'Live'),
    action('live', 'record', 'Enregistrement'),
    action('live', 'replay', 'Garder le moment', 'F9'),
    action('challenge', 'boss', 'Défi : un de plus'),
    action('challenge', 'death', 'Défi : une mort'),
    action('mode', 'game', 'Mode Jeu'),
    action('mode', 'work', 'Mode Travail'),
    action('tool', 'capture', 'Capturer tout l’écran'),
    action('tool', 'snip', 'Capturer une zone'),
  ],
  last: { at: new Date(Date.now() - 4 * 60_000).toISOString(), label: 'Micro', text: 'son coupé', ok: true },
  deck: { app: true, connected: false, outdated: false },
}

const listeners = new Set<() => void>()

export const demoShortcuts = {
  get state() { return state },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  /** Montrer une scène, couper un son, lancer un enregistrement : seul l'affichage change. */
  run(id: string) {
    const a = state.actions.find((x) => x.id === id)
    if (!a || id === 'live:replay') return a ? 'moment enregistré' : ''
    const on = a.group === 'scene' || !a.on
    state = { ...state, actions: state.actions.map((x) => (x.id === id ? { ...x, on } : a.group === 'scene' && x.group === 'scene' ? { ...x, on: false } : x)) }
    listeners.forEach((l) => l())
    return a.group === 'scene' ? 'affichée' : a.group === 'sound' ? (on ? 'son coupé' : 'son remis') : on ? 'lancé' : 'arrêté'
  },
  save(keys: Record<string, string>) {
    for (const [id, k] of Object.entries(keys)) {
      const other = k && state.actions.find((a) => a.keys === k && a.id !== id)
      if (other) throw new Error(`ces touches servent déjà à « ${other.label} »`)
    }
    state = { ...state, actions: state.actions.map((a) => (a.id in keys ? { ...a, keys: keys[a.id] } : a)) }
    listeners.forEach((l) => l())
  },
}
