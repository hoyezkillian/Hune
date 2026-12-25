import { describe, expect, it } from 'vitest'
import { fileSize, fitsAlready, kindOf, moveItem, stem, toolsFor } from './files'

describe('toolsFor', () => {
  it.each([
    [['a.mp4'], ['discord', 'mp4', 'mp3', 'gif']],
    [['IMG_1.HEIC'], ['jpg', 'png', 'pdf']],
    [['a.jpg', 'b.PNG'], ['jpg', 'png', 'webp', 'discord', 'pdf']],
    [['a.pdf'], ['pages']],
    [['a.pdf', 'b.pdf'], ['pdf']],
    [['a.pdf', 'b.jpg', 'c.heic'], ['pdf']],
    [['a.pdf', 'b.mp4'], []],
    [['a.exe'], []],
    [[], []],
  ])('%j', (names, tools) => expect(toolsFor(names)).toEqual(tools))
})

it('reconnaît un fichier à son extension', () => {
  expect(kindOf('Film.de.vacances.MKV')).toBe('video')
  expect(kindOf('mp4')).toBeNull()
  expect(stem('Film.de.vacances.MKV')).toBe('Film.de.vacances')
})

it('compte la limite de Discord au plus juste', () => {
  expect(fitsAlready(19_999_999, 20)).toBe(true)
  expect(fitsAlready(20 * 1024 * 1024, 20)).toBe(false)
  expect(fileSize(18_800_000)).toBe('18,8 Mo')
})

it('change l’ordre des pages', () => {
  expect(moveItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a'])
  expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
  expect(moveItem(['a', 'b'], 1, 2)).toEqual(['a', 'b'])
})
