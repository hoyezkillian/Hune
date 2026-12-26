import { describe, expect, it } from 'vitest'
import type { ObsItem } from '../../core/types'
import { cropSide, dragSide, moveRect, noCrop, resizeRect, screenMap, squarePlace, wholeImage } from './scenes'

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
  it('tire un côté sans bouger celui d’en face', () => {
    expect(dragSide(cam, 'e', 0.8)).toEqual({ ...cam, w: 0.1 })
    expect(dragSide(cam, 'n', 0.3)).toEqual({ ...cam, y: 0.3, h: 0.6 })
    expect(dragSide(cam, 'w', 2)).toMatchObject({ x: 0.87, w: 0.03 })
    expect(dragSide(cam, 's', 0.995)).toMatchObject({ y: 0.7, h: 0.3 })
  })
  it('taille un carré au milieu, pour une webcam ronde', () => {
    const wide = { rect: { x: 0.2, y: 0.2, w: 0.4, h: 0.4 }, crop: noCrop, ratio: 16 / 9 } as ObsItem
    const at = squarePlace(wide, 16 / 9)!
    expect(at.rect).toEqual({ x: 0.2875, y: 0.2, w: 0.225, h: 0.4 })
    expect(at.crop!.l).toBeCloseTo(0.2188, 3)
    expect(at.crop!.t).toBe(0)
    // Un deuxième clic ne change plus rien.
    expect(squarePlace({ ...wide, rect: at.rect, crop: at.crop!, ratio: 1 }, 16 / 9)).toEqual(at)
    expect(squarePlace({ ...wide, rect: null } as unknown as ObsItem, 16 / 9)).toBeNull()
  })
  it('coupe vers l’intérieur, puis rend ce qui était coupé', () => {
    const cut = cropSide(cam, noCrop, 'w', 0.75)
    expect(cut).toEqual({ rect: { x: 0.75, y: 0.7, w: 0.15, h: 0.2 }, crop: { l: 0.25, t: 0, r: 0, b: 0 }, stretch: false })
    expect(cropSide(cut.rect, cut.crop!, 'w', 0.7)).toMatchObject({ rect: cam, crop: noCrop })
  })
  it('au-delà de l’image, elle grandit sans se déformer', () => {
    const { rect, crop } = cropSide({ x: 0.2, y: 0.2, w: 0.2, h: 0.2 }, noCrop, 'e', 0.6)
    expect(rect).toEqual({ x: 0.2, y: 0.2, w: 0.4, h: 0.2 })
    expect(crop).toEqual({ l: 0, t: 0.25, r: 0, b: 0.25 })
    for (const s of ['n', 's', 'w', 'e'] as const) for (const p of [0.05, 0.25, 0.33, 0.7]) {
      const c0 = { l: 0.1, t: 0.2, r: 0.15, b: 0 }, r0 = { x: 0.2, y: 0.2, w: 0.2, h: 0.2 }
      const n = cropSide(r0, c0, s, p), c = n.crop!
      const shape = (r: typeof r0, k: typeof c0) => (r.w / (1 - k.l - k.r)) / (r.h / (1 - k.t - k.b))
      expect(shape(n.rect, c) / shape(r0, c0)).toBeCloseTo(1, 2)
      for (const v of Object.values(c)) expect(v).toBeGreaterThanOrEqual(0)
    }
  })
  it('remet l’image entière dans la scène', () => {
    const i = { rect: { x: 0.8, y: 0, w: 0.2, h: 1 }, crop: { l: 0.4, t: 0, r: 0.4, b: 0 }, ratio: (16 / 9) * 0.2, stretched: false } as ObsItem
    const w = wholeImage(i, 16 / 9)!
    expect(w.rect.w).toBeCloseTo(w.rect.h)
    expect(w.rect.x + w.rect.w).toBeLessThanOrEqual(1)
    expect(w.crop).toEqual(noCrop)
  })
  it('dessine le plan des écrans, même à gauche du principal', () => {
    const m = screenMap([{ x: 0, y: 0, w: 1920, h: 1080 }, { x: -1920, y: 0, w: 1920, h: 1080 }])
    expect(m.boxes.map((b) => b.left)).toEqual([50, 0])
    expect(m.ratio).toBeCloseTo(3840 / 1080)
  })
})
