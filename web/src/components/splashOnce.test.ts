import { describe, expect, it } from 'vitest'
import { shouldPlaySplash } from './splashOnce'

describe('shouldPlaySplash', () => {
  it('joue la première fois avec les animations actives', () => {
    expect(shouldPlaySplash(true, false, false)).toBe(true)
  })
  it('ne rejoue pas pendant la même visite', () => {
    expect(shouldPlaySplash(true, false, true)).toBe(false)
  })
  it('respecte le réglage Animations de Hune', () => {
    expect(shouldPlaySplash(false, false, false)).toBe(false)
  })
  it('respecte la préférence « moins d’animations » du système', () => {
    expect(shouldPlaySplash(true, true, false)).toBe(false)
  })
})
