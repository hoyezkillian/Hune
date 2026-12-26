import { describe, expect, it } from 'vitest'
import { dayText, dueText, howText, localValue, nextHour, repeatText } from './when'

const now = new Date(2026, 11, 26, 13, 50) // samedi

describe('dire une date', () => {
  it('nomme le jour comme on le dit', () => {
    expect(dayText(new Date(2026, 11, 26, 20), now)).toBe('aujourd’hui à 20:00')
    expect(dayText(new Date(2026, 11, 27, 0, 5), now)).toBe('demain à 00:05')
    expect(dayText(new Date(2026, 11, 25, 23, 59), now)).toBe('hier à 23:59')
    expect(dayText(new Date(2027, 0, 2, 8), now)).toBe('samedi 2 janvier à 08:00')
  })
  it('ne répète pas « aujourd’hui » sur un rappel qui sonne', () => {
    expect(dueText(new Date(2026, 11, 26, 13, 50), now)).toBe('13:50')
    expect(dueText(new Date(2026, 11, 25, 20), now)).toBe('hier à 20:00')
  })
  it('dit la répétition', () => {
    expect(repeatText('', now)).toBe('')
    expect(repeatText('day', now)).toBe('tous les jours')
    expect(repeatText('week', now)).toBe('chaque samedi')
  })
  it('explique comment Hune préviendra', () => {
    const on = { windows: true, game: true, sound: true }
    expect(howText(on, true)).toContain('même en jeu')
    expect(howText({ ...on, sound: false }, true)).not.toContain('son')
    expect(howText(null, true)).toContain('dans Hune')
    expect(howText({ ...on, windows: false, game: false }, false)).toContain('coupés')
  })
  it('propose la prochaine heure ronde, jamais tout de suite', () => {
    expect(nextHour(now).getHours()).toBe(15)
    expect(nextHour(new Date(2026, 11, 26, 13, 10)).getHours()).toBe(14)
    expect(localValue(now)).toBe('2026-12-26T13:50')
  })
})
