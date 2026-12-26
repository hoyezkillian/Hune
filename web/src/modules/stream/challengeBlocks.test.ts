import { describe, expect, it } from 'vitest'
import { demoChallenge } from '../../core/mockChallenge'
import type { Challenge } from '../../core/types'
import { applyTemplate, block, fitPicture, freeSpot, freeze, slide, templates } from './challengeBlocks'
import { drawChallengePanel } from './panelDraw'

const rule = (t: string) => t.length * 55 // une police imaginaire : 0,55 em par lettre
const draw = (c: Challenge, w: number, h: number) => drawChallengePanel(c, w, h, {}, rule)
const base = demoChallenge.state

/** Où finit chaque texte, à partir du dessin lui-même. */
function sizes(svg: string) {
  return [...svg.matchAll(/data-id="([^"]+)" transform="translate\(([\d.-]+) ([\d.-]+)\) scale\(([\d.]+)\)"/g)].map((m) => ({ id: m[1], x: Number(m[2]), y: Number(m[3]), k: Number(m[4]) }))
}

describe('le panneau de défi', () => {
  it.each(templates.flatMap((t) => [[t.id, 768, 389], [t.id, 420, 900], [t.id, 1840, 216], [t.id, 200, 100]] as [string, number, number][]))('%s tient dans %i × %i', (id, w, h) => {
    const c = { ...base, ...applyTemplate(base, templates.find((t) => t.id === id)!) }
    const { boxes, svg } = draw(c, w, h)
    expect(Object.keys(boxes).length).toBeGreaterThan(0)
    for (const b of Object.values(boxes)) {
      expect(b.x).toBeGreaterThanOrEqual(-0.001); expect(b.y).toBeGreaterThanOrEqual(-0.001)
      expect(b.x + b.w).toBeLessThanOrEqual(1.001); expect(b.y + b.h).toBeLessThanOrEqual(1.001)
    }
    expect(svg).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('reste lisible à la taille d’origine', () => {
    for (const t of templates) expect(draw({ ...base, ...applyTemplate(base, t) }, 768, 389).smallest, t.id).toBeGreaterThan(9)
  })

  it('ne dessine pas un bloc sans rien à dire', () => {
    const c = { ...base, games: [], current: '', counters: [], blocks: [block('game'), block('cover'), block('total'), block('games'), block('counter', { counter: 'parti' }), block('bar')] }
    expect(draw(c, 700, 300).boxes).toEqual({})
    expect(draw({ ...c, playing: 'Hades II' }, 700, 300).svg).toContain('Hades II')
  })

  it('écrit les textes comme du texte', () => {
    const c = { ...base, blocks: [block('text', { text: '<script>"&' })] }
    expect(draw(c, 700, 300).svg).toContain('&lt;script&gt;&quot;&amp;')
  })

  it('un liseré arrive quand la couleur se confond avec le fond', () => {
    const look = { ...base.look, background: '#0b0b0a', opacity: 100 }
    const svg = (color: string) => draw({ ...base, look, blocks: [block('text', { text: 'Salut', color })] }, 700, 300).svg
    expect(svg('#141413')).toContain('paint-order'); expect(svg('#ffffff')).not.toContain('paint-order')
  })

  it('passer à la main ne bouge rien', () => {
    const before = draw(base, 768, 389), c = { ...base, blocks: freeze(base.blocks, before.boxes), look: { ...base.look, free: true } }
    const after = sizes(draw(c, 768, 389).svg)
    for (const [i, s] of sizes(before.svg).entries()) {
      expect(Math.abs(after[i].k / s.k - 1), s.id).toBeLessThan(0.06)
      expect(Math.abs(after[i].y - s.y), s.id).toBeLessThan(6)
    }
  })

  it('garde le titre, les jeux et les comptes en changeant de modèle', () => {
    const c = applyTemplate({ ...base, counters: [{ ...base.counters[0], value: 12 }] }, templates.find((t) => t.id === 'versus')!)
    expect(c.blocks[0].text).toBe('Immortal Run')
    expect(c.counters.map((x) => [x.id, x.value])).toEqual([['death', 12], ['win', 0], ['loss', 0]])
  })
})

describe('placer à la main', () => {
  it('trouve une place libre', () => {
    const a = block('text', { at: { x: 0, y: 0, w: 1, h: 0.5 } })
    expect(freeSpot([a]).y).toBeGreaterThanOrEqual(0.5)
    expect(freeSpot([block('text', { at: { x: 0, y: 0, w: 1, h: 1 } })])).toEqual({ x: 0.33, y: 0.4, w: 0.34, h: 0.2 })
  })
  it('reste dans le panneau et s’aligne au milieu', () => {
    expect(slide({ x: 0.7, y: 0.1, w: 0.2, h: 0.2 }, 0.9, -0.9)).toEqual({ x: 0.8, y: 0, w: 0.2, h: 0.2 })
    expect(slide({ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, 0.29, 0).x).toBe(0.4)
  })
  it('donne au cadre la forme de l’image', () => {
    const r = fitPicture({ x: 0.02, y: 0.7, w: 0.4, h: 0.2 }, 1, 16 / 9)
    expect((r.w * 16) / 9 / r.h).toBeCloseTo(1, 2)
    expect(r.y + r.h).toBeLessThanOrEqual(1)
  })
})
