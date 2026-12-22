import { describe, expect, it } from 'vitest'
import { moveRect, resizeRect, screenMap } from './scenes'

const cam = { x: 0.7, y: 0.7, w: 0.2, h: 0.2 }

describe('scènes OBS', () => {
  it('colle un élément aux bords et au centre', () => {
    expect(moveRect(cam, 0.095, 0)).toMatchObject({ x: 0.8, y: 0.7 })
    expect(moveRect(cam, -0.305, -0.3)).toMatchObject({ x: 0.4, y: 0.4 })
  })
  it('garde un bout de l’élément visible', () => {
    expect(moveRect(cam, 5, -5)).toMatchObject({ x: 0.95, y: -0.15 })
  })
  it('agrandit sans déformer, coin opposé fixe', () => {
    const r = resizeRect(cam, 'nw', 0.5, 0.7)
    expect(r.w / r.h).toBeCloseTo(1)
    expect(r.w).toBeCloseTo(0.4)
    expect(r.x + r.w).toBeCloseTo(0.9)
    expect(r.y + r.h).toBeCloseTo(0.9)
    expect(resizeRect(cam, 'se', 0, 0).w).toBeCloseTo(0.05)
  })
  it('dessine le plan des écrans, même à gauche du principal', () => {
    const m = screenMap([{ x: 0, y: 0, w: 1920, h: 1080 }, { x: -1920, y: 0, w: 1920, h: 1080 }])
    expect(m.boxes.map((b) => b.left)).toEqual([50, 0])
    expect(m.ratio).toBeCloseTo(3840 / 1080)
  })
})
