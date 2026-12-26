// Le micro de la démo : rien n'est écouté. Un clic montre ce qui se passe, avec une phrase d'exemple.
import type { VoiceOverview, VoiceSettings, VoiceState } from './types'

const example = 'Il me reste combien de place ?'

let state: VoiceState = { v: 1, available: true, on: true, phase: 'idle', step: '', progress: 0, level: 0, id: 0, target: '', ready: false, error: '' }
let settings: VoiceSettings = { on: true, model: 'precise', device: '', sound: true }
let timers: ReturnType<typeof setTimeout>[] = []
const listeners = new Set<() => void>()

function set(patch: Partial<VoiceState>) {
  state = { ...state, ...patch, v: state.v + 1 }
  listeners.forEach((l) => l())
}
const later = (ms: number, f: () => void) => { timers.push(setTimeout(f, ms)) }
const forget = () => { timers.forEach(clearTimeout); timers = [] }

function write() {
  forget()
  set({ phase: 'writing', level: 0 })
  later(900, () => set({ phase: 'idle', ready: true }))
}

export const demoVoice = {
  get state() { return state },
  get overview(): VoiceOverview { return { state, settings, devices: ['Blue Yeti', 'HyperX QuadCast'] } },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  toggle(client: string) {
    if (state.phase === 'listening') return write()
    if (state.phase !== 'idle') return
    forget()
    set({ phase: 'listening', target: client, id: state.id + 1, ready: false, error: '' })
    for (let i = 1; i < 12; i++) later(i * 180, () => set({ level: i < 10 ? 0.35 + 0.5 * Math.abs(Math.sin(i * 1.7)) : 0.05 }))
    later(2300, write)
  },
  cancel() { forget(); set({ phase: 'idle', level: 0, ready: false }) },
  take() { set({ ready: false }); return example },
  save(change: Partial<VoiceSettings>) { settings = { ...settings, ...change }; set({ on: settings.on }) },
}
