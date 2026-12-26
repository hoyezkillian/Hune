import { describe, expect, it } from 'vitest'
import { demoObs } from '../../core/mockObs'
import type { PanelTheme } from '../../core/types'
import { clampShare, duoRatio, LIVE_SCENE, pictured, webcams } from './cameras'
import { lookOf, modeOf } from './look'

const theme: PanelTheme = { mode: 'light', palette: 'custom', glow: 'normal', tint: ['#4da3ff', '#a970ff'] }

describe('le fond de la vignette', () => {
  it('reste noir ou blanc, quel que soit le thème de Hune', () => {
    expect(lookOf({ look: 'dark', theme })).toEqual({ 'data-look': 'dark' })
    expect(lookOf({ look: 'light', theme: { ...theme, mode: 'dark' } })).toEqual({ 'data-look': 'light' })
  })
  it('reprend les couleurs de Hune', () => {
    expect(modeOf({ look: 'hune', theme })).toBe('light')
    expect(lookOf({ look: 'hune', theme }).style).toHaveProperty('--bg')
    expect(lookOf({ look: 'hune', theme: { ...theme, palette: 'hune' } })).toEqual({ 'data-look': 'light' })
    expect(lookOf({ look: 'hune', theme: { ...theme, palette: 'inconnu' } })).toEqual({ 'data-look': 'light' })
  })
})

describe('la caméra et le chat', () => {
  it('trouve la caméra dans les scènes d’OBS', () => {
    const obs = demoObs.state
    const [cam] = webcams(obs)
    expect(webcams(obs)).toHaveLength(1)
    expect(pictured(obs, '')).toBe(cam)
    expect(pictured(obs, 'renommée')).toBe(cam)
    expect(pictured(obs, LIVE_SCENE)).toBe(obs.current)
    expect(pictured({ ...obs, scenes: [] }, '')).toBe('')
  })
  it('garde à la caméra sa forme en 16:9', () => {
    expect(duoRatio('below', 0.5)).toBeCloseTo(8 / 9)
    expect(duoRatio('right', 0.5)).toBeCloseTo(32 / 9)
    expect([clampShare(0), clampShare(1), clampShare(0.4)]).toEqual([0.2, 0.8, 0.4])
  })
})
