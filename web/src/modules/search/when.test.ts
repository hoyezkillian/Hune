import { describe, expect, it } from 'vitest'
import { readLength, readTime, readWhen } from './when'

const now = new Date(2026, 11, 26, 10, 0) // samedi
const at = (q: string) => {
  const w = readWhen(q, now)
  return w && `${w.day.getMonth() + 1}/${w.day.getDate()} ${w.time ? `${w.time.hours}:${w.time.minutes}` : '?'}`
}

describe('readWhen', () => {
  it.each([
    ['demain à 21h', '12/27 21:0'], ['ce soir à 20h30', '12/26 20:30'], ['après-demain à 18 h', '12/28 18:0'], ['vendredi à 21 h 30', '1/1 21:30'], ['samedi à 20h', '1/2 20:0'],
    ['le 28 décembre à 21h', '12/28 21:0'], ['le 3 janvier à 14:00', '1/3 14:0'], ['le 28/12 à 21h', '12/28 21:0'], ['tomorrow at 9pm', '12/27 21:0'], ['on friday at 8:30 pm', '1/1 20:30'], ['january 3rd at 2pm', '1/3 14:0'],
    ['le 31 à 21h', '12/31 21:0'], ['le 5 à 9h', '1/5 9:0'], ['lundi 4 à 9h', '1/4 9:0'], ['le 21h', '12/26 21:0'],
    ['à 21h', '12/26 21:0'], ['à 9h', '12/27 9:0'], ['demain', '12/27 ?'], ['demain à minuit', '12/27 0:0'], ['demain à 21h pendant 3h', '12/27 21:0'],
  ])('« %s »', (q, want) => expect(at(q)).toBe(want))
  it('ne devine rien', () => {
    expect(readWhen('prévois un live', now)).toBeNull()
    expect(readWhen('le 31 février', now)).toBeNull()
    expect(readTime('à 27h')).toBeNull()
    expect(readTime('pendant 3 h')).toBeNull()
    expect(readLength('pendant 2 h 30')).toBe(150)
    expect(readLength('for 90 minutes')).toBe(90)
    expect(readLength('demain')).toBeNull()
  })
})
