import { describe, expect, it } from 'vitest'
import { careOverview } from '../../core/mockCare'
import { extraCopies, formatSize, isLastCopy, selected, wasted } from './selection'

const { scan } = careOverview
const group = scan.duplicates[0]

describe('care selection', () => {
  it('formats sizes in plain units', () => {
    expect(formatSize(0)).toBe('0 Mo')
    expect(formatSize(300)).toBe('1 Ko')
    expect(formatSize(18 * 1024 ** 2)).toBe('18 Mo')
    expect(formatSize(1.5 * 1024 ** 3)).toBe('1,5 Go')
  })

  it('suggests every copy but the oldest', () => {
    expect(extraCopies(scan.duplicates)).toEqual(['f2', 'f4'])
    expect(wasted(group)).toBe(group.bytes)
  })

  it('locks the last remaining copy', () => {
    expect(isLastCopy(group, 'f1', new Set(['f2']))).toBe(true)
    expect(isLastCopy(group, 'f2', new Set(['f2']))).toBe(false)
    expect(isLastCopy(group, 'f1', new Set())).toBe(false)
  })

  it('sums the selection and ignores unknown ids', () => {
    const s = selected(scan, new Set(['d4', 'f4', 'gone']))
    expect(s.ids).toEqual(['d4', 'f4'])
    expect(s.bytes).toBe(82 * 1024 ** 2)
  })
})
