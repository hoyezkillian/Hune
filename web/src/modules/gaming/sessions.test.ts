import { describe, expect, it } from 'vitest'
import type { GameSession } from '../../core/types'
import { comfort, duration, weekStart, weekStats } from './sessions'

const s = (name: string, start: Date, minutes: number): GameSession => ({
  id: name + start.getTime(), appId: 1, name, start: start.toISOString(), end: start.toISOString(), minutes, live: false,
  cpuAvg: 0, cpuMax: 0, ramMax: 0, gpuAvg: null, gpuMax: null, gpuTempMax: null, fpsAvg: null, fpsLow: null, fpsNow: null,
})

describe('sessions de jeu', () => {
  const now = new Date(2026, 11, 10, 12) // jeudi 10 déc.

  it('commence la semaine le lundi', () => {
    expect(weekStart(now)).toEqual(new Date(2026, 11, 7))
  })

  it('ne compte que la semaine en cours, jour par jour', () => {
    const st = weekStats([
      s('ELDEN RING', new Date(2026, 11, 10, 9), 90),
      s('ELDEN RING', new Date(2026, 11, 8, 21), 60),
      s('Hades', new Date(2026, 11, 7, 0, 30), 100),
      s('Hades', new Date(2026, 11, 6, 22), 300),
    ], now)
    expect(st).toEqual({ weekMinutes: 250, weekSessions: 3, topGame: 'ELDEN RING', daysMinutes: [100, 60, 0, 90, 0, 0, 0] })
  })

  it('dit en mots simples si la partie était fluide', () => {
    const base = s('Hades', now, 30)
    expect(comfort({ ...base, fpsAvg: 59.4 })).toBe('Fluide · 59 images/s')
    expect(comfort({ ...base, fpsAvg: 59, fpsNow: 24 })).toBe('Saccadé · 24 images/s')
    expect(comfort({ ...base, cpuAvg: 41, gpuTempMax: 88 })).toBe('Processeur à 41 % · carte graphique chaude (88 °C)')
  })

  it('écrit les durées', () => {
    expect(duration(40)).toBe('40 min')
    expect(duration(120)).toBe('2 h')
    expect(duration(75)).toBe('1 h 15')
  })
})
