import { describe, expect, it } from 'vitest'
import { colorsOf, contrast, paletteIds, type Glow, type Mode, type Tint } from './palettes'

const modes: Mode[] = ['dark', 'light']
const glows: Glow[] = ['soft', 'normal', 'vivid']
// du plus sage au pire : noir, blanc, couleurs pures
const tints: Tint[] = [['#4da3ff', '#a970ff'], ['#000000', '#ffffff'], ['#ffff00', '#0000ff'], ['#00ff00', '#ff00ff'], ['#ff0000', '#00ffff']]

describe('colorsOf', () => {
  it('leaves the black and white theme to index.css', () => {
    expect(colorsOf('hune', 'dark', 'normal', tints[0])).toBeNull()
  })

  it('keeps text readable on every surface of every theme', () => {
    const weak: string[] = []
    for (const id of paletteIds) for (const mode of modes) for (const glow of glows) for (const tint of id === 'custom' ? tints : [tints[0]]) {
      const c = colorsOf(id, mode, glow, tint)
      if (!c) continue
      for (const back of ['--bg', '--panel', '--panel-2', '--glow-1', '--glow-2', '--glow-3'] as const) {
        for (const [text, min] of [['--fg', 7], ['--dim', 4.5], ['--warn', 4.5], ['--crit', 4.5], ['--green', 4.5], ['--accent', 4.5]] as const) {
          const got = contrast(c[text], c[back])
          if (got < min) weak.push(`${id} ${mode} ${glow} ${tint} ${text} sur ${back} : ${got.toFixed(2)}`)
        }
      }
    }
    expect(weak).toEqual([])
  })

  it('always gives colors the screen can show', () => {
    for (const mode of modes) for (const tint of tints) {
      for (const v of Object.values(colorsOf('custom', mode, 'vivid', tint)!)) expect(v).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})
