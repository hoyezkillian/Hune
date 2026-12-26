// Rappels de la démo : ils sonnent pour de vrai, dans la page, et s'effacent en la fermant.
import type { Reminder, Reminders } from './types'

function tonight(): Date {
  const d = new Date()
  d.setHours(20, 0, 0, 0)
  if (d.getTime() - Date.now() < 3_600_000) d.setDate(d.getDate() + 1)
  return d
}

let state: Reminders = { reminders: [{ id: 'demo', text: 'Lancer le live', at: tonight().toISOString(), repeat: '' }], rung: [] }
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function set(next: Partial<Reminders>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
  clearTimeout(timer)
  const first = state.reminders[0]
  if (first) timer = setTimeout(ring, Math.min(60_000, Math.max(0, Date.parse(first.at) - Date.now())))
}

function ring() {
  const now = Date.now()
  const due = state.reminders.filter((r) => Date.parse(r.at) <= now)
  const again = due.filter((r) => r.repeat).map((r) => {
    const at = new Date(r.at)
    while (at.getTime() <= now) at.setDate(at.getDate() + (r.repeat === 'week' ? 7 : 1))
    return { ...r, id: crypto.randomUUID(), at: at.toISOString() }
  })
  set({
    reminders: sorted([...state.reminders.filter((r) => !due.includes(r)), ...again]),
    rung: [...state.rung, ...due.map(({ id, text, at }) => ({ id, text, at, rangAt: new Date(now).toISOString() }))],
  })
}

const sorted = (list: Reminder[]) => list.sort((a, b) => a.at.localeCompare(b.at))

export const demoReminders = {
  get state() { return state },
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } },
  add(text: string, at: Date, repeat: Reminder['repeat']) { set({ reminders: sorted([...state.reminders, { id: crypto.randomUUID(), text, at: at.toISOString(), repeat }]) }) },
  remove(id: string) { set({ reminders: state.reminders.filter((r) => r.id !== id), rung: state.rung.filter((r) => r.id !== id) }) },
  snooze(id: string, minutes: number) {
    const r = state.rung.find((x) => x.id === id)
    if (!r) return
    set({ rung: state.rung.filter((x) => x !== r), reminders: sorted([...state.reminders, { id, text: r.text, at: new Date(Date.now() + minutes * 60_000).toISOString(), repeat: '' }]) })
  },
}
