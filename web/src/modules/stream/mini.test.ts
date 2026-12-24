import { describe, expect, it } from 'vitest'
import { cornerByKey, nearestCorner, parseMini } from './mini'

describe('mini-fenêtre du live', () => {
  it('relit les choix enregistrés et répare les valeurs inconnues', () => {
    expect(parseMini(null)).toEqual({ on: false, chat: false, corner: 'br', width: 340, chatHeight: 240 })
    expect(parseMini('null')).toEqual({ on: false, chat: false, corner: 'br', width: 340, chatHeight: 240 })
    expect(parseMini('{"on":true,"corner":"tl","width":9999,"chat":true,"chatHeight":5}')).toEqual({ on: true, chat: true, corner: 'tl', width: 720, chatHeight: 110 })
    expect(parseMini('{"on":"oui","corner":"milieu","width":"x"}')).toEqual({ on: false, chat: false, corner: 'br', width: 340, chatHeight: 240 })
  })
  it('se range dans le coin le plus proche, sans compter le menu', () => {
    const area = { left: 256, top: 0, right: 1256, bottom: 800 }
    expect(nearestCorner(700, 100, area)).toBe('tl')
    expect(nearestCorner(800, 100, area)).toBe('tr')
    expect(nearestCorner(300, 700, area)).toBe('bl')
    expect(nearestCorner(1200, 700, area)).toBe('br')
  })
  it('change de coin avec les flèches', () => {
    expect(cornerByKey('br', 'ArrowUp')).toBe('tr')
    expect(cornerByKey('br', 'ArrowLeft')).toBe('bl')
    expect(cornerByKey('tl', 'ArrowUp')).toBe('tl')
    expect(cornerByKey('tl', 'a')).toBeNull()
  })
})
