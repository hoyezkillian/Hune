// Panneau de la démo : les curseurs et les scènes bougent, mais ne règlent rien.
import type { PanelChange, PanelNow, PanelOverview } from './types'
import { demoShortcuts } from './mockShortcuts'

let overview: PanelOverview = { available: true, state: 'closed', minimized: false, error: '', detail: '', settings: {
  keep: true, keepChat: true, hidden: true, look: 'dark', theme: { mode: 'dark', palette: 'hune', glow: 'normal', tint: ['#4da3ff', '#a970ff'] }, opacity: 90,
  stats: ['fps', 'cpu', 'gpu', 'ram'], cam: false, camName: '', layout: 'below', share: 0.5,
} }
let now: PanelNow = {
  stats: { cpu: 41, cpuTemp: 62, ram: 58, gpu: 87, gpuTemp: 68, fps: 118, game: 'ELDEN RING', needsAdmin: false },
  sound: {
    master: { volume: 70, muted: false },
    apps: [
      { id: 'discord', name: 'Discord', volume: 85, muted: false, active: true },
      { id: 'eldenring', name: 'ELDEN RING', volume: 60, muted: false, active: true },
      { id: 'chrome', name: 'Google Chrome', volume: 100, muted: true, active: false },
      { id: 'spotify', name: 'Spotify', volume: 25, muted: false, active: true },
    ],
  },
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export const demoPanel = {
  get overview() { return overview },
  get now() { return now },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  save({ reset, ...settings }: PanelChange) {
    if (reset) return // dans la démo, la vignette a déjà sa taille d'origine
    overview = { ...overview, settings: { ...overview.settings, ...settings } }
    changed()
  },
  sound({ id, ...change }: { id: string; volume?: number; muted?: boolean }) {
    const s = now.sound
    if (!s?.master) return
    now = { ...now, sound: id ? { ...s, apps: s.apps.map((a) => (a.id === id ? { ...a, ...change } : a)) } : { ...s, master: { ...s.master, ...change } } }
    changed()
  },
  run: (id: string) => demoShortcuts.run(id),
}
